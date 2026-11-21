import { and, eq, sql } from "drizzle-orm";
import { expect, it } from "vitest";
import {
  agenda,
  agendamento,
  anexo,
  arquivo,
  atendimento,
  atendimentoHistorico,
  atendimentoProcedimento,
  estadoAgenda,
  procedimento,
  tipoAtendimento,
} from "../src/schema/index.ts";
import {
  criarCliente,
  criarEscritorio,
  criarProfissional,
} from "./fixtures.ts";
import { dbTeste } from "./setup.ts";

async function preparar(codigo: string, tipo: "AGENDADO" | "AVULSO") {
  const { id: escritorioId } = await criarEscritorio(dbTeste, { codigo });
  const cliente = await criarCliente(dbTeste, escritorioId);
  const profissional = await criarProfissional(dbTeste, escritorioId);
  await dbTeste
    .insert(tipoAtendimento)
    .values({ codigo: tipo, nome: tipo })
    .onConflictDoNothing({ target: tipoAtendimento.codigo });
  const [registro] = await dbTeste
    .select({ id: tipoAtendimento.id })
    .from(tipoAtendimento)
    .where(eq(tipoAtendimento.codigo, tipo));
  return {
    escritorioId,
    clienteId: cliente.id,
    profissionalId: profissional.id,
    tipoAtendimentoId: registro.id,
  };
}

it("instala as oito tabelas de atendimento e os campos do ciclo", async () => {
  const colunas = await dbTeste.execute<{ tabela: string; coluna: string }>(sql`
    select table_name as tabela, column_name as coluna
    from information_schema.columns
    where table_schema = 'public'
  `);
  expect(colunas).toEqual(
    expect.arrayContaining([
      { tabela: "tipo_atendimento", coluna: "codigo" },
      { tabela: "atendimento", coluna: "finalizado_em" },
      { tabela: "atendimento", coluna: "finalizado_por" },
      { tabela: "atendimento", coluna: "reaberto_em" },
      { tabela: "atendimento_historico", coluna: "data" },
      { tabela: "atendimento_procedimento", coluna: "quantidade" },
      { tabela: "atendimento_contrato", coluna: "contrato_id" },
      { tabela: "padrao_atendimento_documento", coluna: "nome" },
      { tabela: "padrao_atend_modelo_doc", coluna: "modelo_documento_id" },
      { tabela: "anexo", coluna: "arquivo_id" },
    ]),
  );
  const dominios = await dbTeste.execute<{ codigo: string }>(sql`
    select unnest(enum_range(null::codigo_tipo_atendimento))::text as codigo
  `);
  expect(dominios.map(({ codigo }) => codigo)).toEqual(["AGENDADO", "AVULSO"]);
  const vinculoFinanceiro = await dbTeste.execute<{ existe: boolean }>(sql`
    select exists (
      select 1 from pg_constraint
      where conname = 'conta_atendimento_fk'
        and conrelid = 'conta'::regclass and confrelid = 'atendimento'::regclass
    ) as existe
  `);
  expect(vinculoFinanceiro[0].existe).toBe(true);
});

it("03/RN-ATD-002: reserva um atendimento por agendamento e permite anotações avulsas distintas", async () => {
  const base = await preparar("atendimento-agendado", "AGENDADO");
  const { escritorioId, profissionalId, clienteId } = base;
  const [calendario] = await dbTeste
    .insert(agenda)
    .values({ escritorioId, profissionalId, nome: "Agenda" })
    .returning({ id: agenda.id });
  const [estado] = await dbTeste
    .insert(estadoAgenda)
    .values({
      escritorioId,
      codigo: "confirmado",
      nome: "Confirmado",
      cor: "#1686A7",
    })
    .returning({ id: estadoAgenda.id });
  const [origem] = await dbTeste
    .insert(agendamento)
    .values({
      escritorioId,
      clienteId,
      agendaId: calendario.id,
      estadoAgendaId: estado.id,
      dtInicial: new Date("2026-12-01T12:00:00Z"),
      dtFinal: new Date("2026-12-01T12:30:00Z"),
    })
    .returning({ id: agendamento.id });
  const dados = { ...base, agendamentoId: origem.id };
  await dbTeste.insert(atendimento).values(dados);
  await expect(dbTeste.insert(atendimento).values(dados)).rejects.toMatchObject(
    {
      cause: { code: "23505" },
    },
  );
  const avulso = await preparar("atendimento-avulso", "AVULSO");
  const anotacoes = await dbTeste
    .insert(atendimento)
    .values([avulso, avulso])
    .returning({ id: atendimento.id });
  expect(anotacoes[0].id).not.toBe(anotacoes[1].id);
});

it("03/RN-ATD-017: guarda entradas com datas independentes e preserva os decimais", async () => {
  const base = await preparar("atendimento-historico", "AVULSO");
  const { escritorioId } = base;
  const [registro] = await dbTeste
    .insert(atendimento)
    .values({
      ...base,
      valorTotal: "1851.84",
    })
    .returning();
  const atendimentoId = registro.id;
  const primeiro = new Date("2026-11-19T12:00:00Z");
  const segundo = new Date("2026-11-20T12:00:00Z");
  await dbTeste.insert(atendimentoHistorico).values([
    {
      escritorioId,
      atendimentoId,
      historico: "Segundo registro",
      data: segundo,
    },
    {
      escritorioId,
      atendimentoId,
      historico: "Primeiro registro",
      data: primeiro,
    },
  ]);
  const historicos = await dbTeste
    .select({
      data: atendimentoHistorico.data,
      historico: atendimentoHistorico.historico,
    })
    .from(atendimentoHistorico)
    .where(
      and(
        eq(atendimentoHistorico.escritorioId, escritorioId),
        eq(atendimentoHistorico.atendimentoId, atendimentoId),
      ),
    )
    .orderBy(atendimentoHistorico.data, atendimentoHistorico.id);
  expect(historicos).toEqual([
    { data: primeiro, historico: "Primeiro registro" },
    { data: segundo, historico: "Segundo registro" },
  ]);
  const [servico] = await dbTeste
    .insert(procedimento)
    .values({
      escritorioId,
      codigo: "CONSULTA",
      nome: "Consulta",
      cor: "#1686A7",
    })
    .returning();
  const [linha] = await dbTeste
    .insert(atendimentoProcedimento)
    .values({
      escritorioId,
      atendimentoId,
      procedimentoId: servico.id,
      quantidade: "1.50",
      valor: "1234.56",
      valorTotal: "1851.84",
    })
    .returning();
  expect(registro.valorTotal).toBe("1851.84");
  expect(linha).toMatchObject({
    quantidade: "1.5000",
    valor: "1234.56",
    valorTotal: "1851.84",
  });
});

it("recusa contatos, históricos e arquivos de outro escritório", async () => {
  const base = await preparar("atendimento-escritorio-a", "AVULSO");
  const outro = await preparar("atendimento-escritorio-b", "AVULSO");
  const [registro] = await dbTeste.insert(atendimento).values(base).returning();
  await expect(
    dbTeste.insert(atendimento).values({
      ...base,
      clienteId: outro.clienteId,
    }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
  await expect(
    dbTeste.insert(atendimentoHistorico).values({
      escritorioId: outro.escritorioId,
      atendimentoId: registro.id,
      historico: "Fora do escritório",
    }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
  const [metadados] = await dbTeste
    .insert(arquivo)
    .values({
      escritorioId: outro.escritorioId,
      nomeOriginal: "registro.pdf",
      mime: "application/pdf",
      tamanho: 80,
      sha256: "a".repeat(64),
      caminho: "teste/registro.pdf",
    })
    .returning({ id: arquivo.id });
  await expect(
    dbTeste.insert(anexo).values({
      escritorioId: base.escritorioId,
      atendimentoId: registro.id,
      arquivoId: metadados.id,
    }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
});
