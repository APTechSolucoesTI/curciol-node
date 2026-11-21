import { and, eq, sql } from "drizzle-orm";
import { expect, it } from "vitest";
import {
  agenda,
  agendaExcecao,
  agendamento,
  convidado,
  estadoAgenda,
  procedimento,
} from "../src/schema/agenda.ts";
import { semearAgenda } from "../src/seed/agenda.ts";
import { criarCliente, criarEscritorio, criarProfissional } from "./fixtures.ts";
import { dbTeste } from "./setup.ts";

async function preparar(codigo: string) {
  const { id: escritorioId } = await criarEscritorio(dbTeste, { codigo });
  const cliente = await criarCliente(dbTeste, escritorioId);
  const profissional = await criarProfissional(dbTeste, escritorioId);
  const [servico] = await dbTeste
    .insert(procedimento)
    .values({ escritorioId, nome: "Consulta", codigo: "CONSULTA", cor: "#1A6B8A" })
    .returning();
  const [estado] = await dbTeste
    .insert(estadoAgenda)
    .values({ escritorioId, nome: "Agendado", codigo: "agendado", cor: "#1686A7" })
    .returning();
  const [calendario] = await dbTeste
    .insert(agenda)
    .values({
      escritorioId,
      profissionalId: profissional.id,
      procedimentoId: servico.id,
      nome: "Agenda teste",
    })
    .returning();
  return {
    escritorioId,
    cliente,
    estado,
    calendario,
    inicio: new Date("2026-11-23T13:00:00Z"),
    fim: new Date("2026-11-23T13:30:00Z"),
  };
}

it("instala as 15 tabelas da agenda e remove as colunas da D-09", async () => {
  const tabelas = await dbTeste.execute<{ nome: string }>(sql`
    select table_name as nome from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
  `);
  expect(tabelas.map((t) => t.nome)).toEqual(expect.arrayContaining([
    "agenda", "agenda_profissional", "agenda_excecao", "bloqueio", "compromisso",
    "convidado", "convidado_compromisso", "tipo_compromisso", "estado_agenda",
    "estado_agendamento", "agendamento", "agendamento_procedimento",
    "agendamento_financeiro", "procedimento", "procedimento_preco",
  ]));
  const colunas = await dbTeste.execute<{ tabela: string; coluna: string }>(sql`
    select table_name as tabela, column_name as coluna
    from information_schema.columns where table_schema = 'public'
      and table_name in ('agenda', 'agendamento', 'agenda_profissional', 'bloqueio')
  `);
  const removidas = [
    "publica", "visualizacao_inicial", "fl_manipula_atendimento",
    "horario_bloqueio_original", "ativo",
  ];
  for (const removida of removidas) {
    expect(colunas.map((c) => c.coluna)).not.toContain(removida);
  }
  for (const tabela of ["agenda", "agendamento", "bloqueio"]) {
    expect(colunas).toContainEqual({ tabela, coluna: "excluido_em" });
  }
});

it("D-01 e D-02: cria agendas sem choque e instala os seis estados ativos no esquema", async () => {
  const a = await preparar("schema-agenda");
  expect(a.calendario).toMatchObject({
    permiteChoqueHorario: false, horarioInicial: "08:00:00",
    horarioFinal: "18:00:00", duracao: 30,
  });
  const estados = await dbTeste.execute<{ codigo: string }>(sql`
    select unnest(enum_range(null::codigo_estado_agenda))::text as codigo
  `);
  expect(estados.map((e) => e.codigo).sort()).toEqual([
    "agendado", "atendido", "cancelado", "confirmado", "em_atendimento", "nao_compareceu",
  ]);
  const [existente] = await dbTeste
    .update(agenda)
    .set({ permiteChoqueHorario: true })
    .where(and(
      eq(agenda.escritorioId, a.escritorioId),
      eq(agenda.id, a.calendario.id),
    ))
    .returning();
  expect(existente.permiteChoqueHorario).toBe(true);
});

it("restringe agenda, cliente, estado e convidados ao escritório e rejeita períodos inválidos", async () => {
  const a = await preparar("schema-agenda-a");
  const b = await preparar("schema-agenda-b");
  const dados = {
    escritorioId: a.escritorioId,
    clienteId: a.cliente.id,
    agendaId: a.calendario.id,
    estadoAgendaId: a.estado.id,
    dtInicial: a.inicio,
    dtFinal: a.fim,
  };
  const externos = [
    { agendaId: b.calendario.id },
    { clienteId: b.cliente.id },
    { estadoAgendaId: b.estado.id },
  ];
  for (const externo of externos) {
    await expect(dbTeste.insert(agendamento).values({ ...dados, ...externo }))
      .rejects.toMatchObject({ cause: { code: "23503" } });
  }
  await expect(dbTeste.insert(agendamento).values({ ...dados, dtFinal: a.inicio }))
    .rejects.toMatchObject({ cause: { code: "23514" } });
  const [registro] = await dbTeste.insert(agendamento).values(dados).returning();
  await expect(dbTeste.insert(convidado).values({
    escritorioId: a.escritorioId, agendamentoId: registro.id, agendaId: b.calendario.id,
  })).rejects.toMatchObject({ cause: { code: "23503" } });
  await expect(dbTeste.insert(agendaExcecao).values({
    escritorioId: a.escritorioId,
    agendaId: a.calendario.id,
    dtInicio: a.fim,
    dtFinal: a.inicio,
    observacao: "Horário de teste",
  })).rejects.toMatchObject({ cause: { code: "23514" } });
});

it("semeia os seis estados e Consulta e Retorno uma vez por escritório", async () => {
  const a = await criarEscritorio(dbTeste, { codigo: "seed-agenda-a" });
  const b = await criarEscritorio(dbTeste, { codigo: "seed-agenda-b" });
  await dbTeste.transaction((tx) => semearAgenda(tx, a.id));
  await dbTeste
    .update(estadoAgenda)
    .set({ nome: "Confirmado pelo cliente" })
    .where(and(eq(estadoAgenda.escritorioId, a.id), eq(estadoAgenda.codigo, "confirmado")));
  await dbTeste.transaction((tx) => semearAgenda(tx, a.id));
  await dbTeste.transaction((tx) => semearAgenda(tx, b.id));
  const estadosA = await dbTeste.select().from(estadoAgenda).where(eq(estadoAgenda.escritorioId, a.id));
  const estadosB = await dbTeste.select().from(estadoAgenda).where(eq(estadoAgenda.escritorioId, b.id));
  const servicosA = await dbTeste.select().from(procedimento).where(eq(procedimento.escritorioId, a.id));
  expect(estadosA).toHaveLength(6);
  expect(estadosA.find((e) => e.codigo === "confirmado")?.nome).toBe("Confirmado pelo cliente");
  expect(estadosB).toHaveLength(6);
  expect(estadosB.find((e) => e.codigo === "confirmado")?.nome).toBe("Confirmado");
  expect(servicosA.map((s) => s.codigo).sort()).toEqual(["CONSULTA", "RETORNO"]);
});
