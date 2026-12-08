import {
  agenda,
  agendamento,
  agendamentoProcedimento,
  atendimento,
  atendimentoProcedimento,
  estadoAgenda,
  parceiro,
  procedimento,
  tipoAtendimento,
} from "@curciol/db/schema";
import { filtroDashboardSchema } from "@curciol/shared/dashboards";
import { sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { criarEscritorio, criarPessoa } from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import type { Contexto } from "../src/contexto.ts";
import { consultarDashboardAgenda } from "../src/tarefas/dashboard-agenda.service.ts";
import { consultarDashboardAtendimento } from "../src/tarefas/dashboard-atendimento.service.ts";

async function preparar(codigo: string) {
  const { id: escritorioId } = await criarEscritorio(dbTeste, { codigo });
  const pessoa = await criarPessoa(dbTeste, escritorioId);
  const [primeira, segunda] = await dbTeste
    .insert(agenda)
    .values([
      {
        escritorioId,
        profissionalId: pessoa.id,
        nome: "Agenda A",
        cor: "#146A63",
      },
      {
        escritorioId,
        profissionalId: pessoa.id,
        nome: "Agenda B",
        cor: "#704DA5",
      },
    ])
    .returning();
  const [confirmado, cancelado, falta] = await dbTeste
    .insert(estadoAgenda)
    .values([
      {
        escritorioId,
        codigo: "confirmado",
        nome: "Confirmado",
        cor: "#123456",
      },
      { escritorioId, codigo: "cancelado", nome: "Cancelado", cor: "#123456" },
      { escritorioId, codigo: "nao_compareceu", nome: "Falta", cor: "#123456" },
    ])
    .returning();
  const [consulta, retorno] = await dbTeste
    .insert(procedimento)
    .values([
      { escritorioId, nome: "Consulta", cor: "#123456" },
      { escritorioId, nome: "Retorno", cor: "#123456" },
    ])
    .returning();
  const [parceiroA, parceiroB] = await dbTeste
    .insert(parceiro)
    .values([
      { escritorioId, nome: "Parceiro A" },
      { escritorioId, nome: "Parceiro B" },
    ])
    .returning();
  const tipos = await dbTeste
    .insert(tipoAtendimento)
    .values([
      { codigo: "AGENDADO", nome: "Agendado" },
      { codigo: "AVULSO", nome: "Avulso" },
    ])
    .onConflictDoUpdate({
      target: tipoAtendimento.codigo,
      set: { nome: sql`excluded.nome` },
    })
    .returning();
  const ctx: Contexto = {
    db: dbTeste,
    escritorioId: Number(escritorioId),
    usuario: { id: 1, nome: "Operador", isAdmin: false, isSocio: false },
    permissoes: new Set([
      "dashboard-agendamento:ver",
      "dashboard-atendimento:ver",
    ]),
    agora: new Date("2026-12-01T02:00:00Z"),
    requestId: "dashboard-teste",
  };

  async function registrar({
    local = primeira.id,
    estado = confirmado.id,
    inicio = "2026-11-01T03:00:00Z",
    valor = "100.10",
    avulso = false,
    varios = false,
    semValor = false,
  } = {}) {
    const dtInicio = new Date(inicio);
    const dtFinal = new Date(dtInicio.getTime() + 30 * 60 * 1000);
    let agendamentoId: bigint | null = null;
    if (!avulso) {
      const [reserva] = await dbTeste
        .insert(agendamento)
        .values({
          escritorioId,
          agendaId: local,
          clienteId: pessoa.id,
          estadoAgendaId: estado,
          dtInicial: dtInicio,
          dtFinal,
        })
        .returning();
      agendamentoId = reserva.id;
      if (!semValor) {
        await dbTeste.insert(agendamentoProcedimento).values({
          escritorioId,
          agendamentoId,
          procedimentoId: consulta.id,
          parceiroId: parceiroA.id,
          quantidade: "1",
          valor,
          valorTotal: valor,
        });
        if (varios)
          await dbTeste.insert(agendamentoProcedimento).values({
            escritorioId,
            agendamentoId,
            procedimentoId: retorno.id,
            parceiroId: parceiroB.id,
            quantidade: "1",
            valor: "10.09",
            valorTotal: "10.09",
          });
      }
    }
    const [item] = await dbTeste
      .insert(atendimento)
      .values({
        escritorioId,
        agendamentoId,
        profissionalId: pessoa.id,
        clienteId: pessoa.id,
        tipoAtendimentoId: tipos.find(
          ({ codigo }) => codigo === (avulso ? "AVULSO" : "AGENDADO"),
        )!.id,
        dtInicio,
        dtFinal,
        valorTotal: semValor ? "0.00" : varios ? "110.19" : valor,
      })
      .returning();
    if (!semValor) {
      await dbTeste.insert(atendimentoProcedimento).values({
        escritorioId,
        atendimentoId: item.id,
        procedimentoId: consulta.id,
        quantidade: "1",
        valor,
        valorTotal: valor,
      });
      if (varios)
        await dbTeste.insert(atendimentoProcedimento).values({
          escritorioId,
          atendimentoId: item.id,
          procedimentoId: retorno.id,
          quantidade: "1",
          valor: "10.09",
          valorTotal: "10.09",
        });
    }
  }
  return { ctx, primeira, segunda, cancelado, falta, registrar };
}

it("valida mês, ano e agenda no dashboard com o contrato Zod", () => {
  expect(
    filtroDashboardSchema.safeParse({ mes: "11", ano: "2026", agendaId: "1" })
      .success,
  ).toBe(true);
  for (const filtro of [
    { mes: "13" },
    { mes: "11'" },
    { ano: "novembro" },
    { agendaId: "1 2" },
    { agendaId: "9223372036854775808" },
    { campo: "agenda" },
    { periodo: "todos", ano: "2026" },
  ]) {
    expect(filtroDashboardSchema.safeParse(filtro).success).toBe(false);
  }
});

it("traz o histórico todo ou o mês com série diária, respeitando a cor e o filtro da agenda", async () => {
  const { ctx, primeira, segunda, registrar, cancelado } =
    await preparar("dsh-historico");
  await registrar();
  await registrar({
    local: segunda.id,
    inicio: "2025-08-05T03:00:00Z",
    valor: "20.10",
  });
  await registrar({ estado: cancelado.id, inicio: "2025-08-06T03:00:00Z" });
  const outro = await preparar("dsh-historico-outro");
  await outro.registrar();
  const filtro = filtroDashboardSchema.parse({ periodo: "todos" });
  for (const consultar of [
    consultarDashboardAgenda,
    consultarDashboardAtendimento,
  ]) {
    expect(await consultar(ctx, filtro)).toMatchObject({
      quantidade: 2,
      porMes: [
        { mes: "2025-08", quantidade: 1 },
        { mes: "2026-11", quantidade: 1 },
      ],
      porAgenda: expect.arrayContaining([
        {
          id: segunda.id.toString(),
          nome: "Agenda B",
          cor: "#704DA5",
          valor: "20.10",
        },
      ]),
    });
    expect(
      await consultar(ctx, { ...filtro, agendaId: primeira.id.toString() }),
    ).toMatchObject({ quantidade: 1 });
    expect(await consultar(ctx, {})).toMatchObject({
      porDia: [{ dia: "2026-11-01", quantidade: 1 }],
    });
  }
});

it("calcula os seis indicadores de Agendamento com mês de São Paulo, valores exatos e filtro de agenda", async () => {
  const { ctx, primeira, segunda, cancelado, falta, registrar } =
    await preparar("dsh-agenda");
  await registrar({ varios: true });
  await registrar({ semValor: true });
  await registrar({ local: segunda.id, valor: "35.20" });
  await registrar({ estado: cancelado.id });
  await registrar({ estado: falta.id });
  await registrar({ inicio: "2026-11-01T02:59:59Z", valor: "14.31" });
  await registrar({ inicio: "2026-12-01T03:00:00Z" });
  const outra = await preparar("dsh-agenda-outra");
  await outra.registrar();
  const painel = await consultarDashboardAgenda(ctx, {});
  expect(painel).toEqual({
    filtro: { ano: "2026", mes: "11", agendaId: null },
    quantidade: 3,
    totalBruto: "145.39",
    porAgenda: [
      {
        id: segunda.id.toString(),
        nome: "Agenda B",
        cor: "#704DA5",
        valor: "35.20",
      },
      {
        id: primeira.id.toString(),
        nome: "Agenda A",
        cor: "#146A63",
        valor: "110.19",
      },
    ],
    porProcedimento: [
      { nome: "Consulta", valor: "135.30" },
      { nome: "Retorno", valor: "10.09" },
    ],
    porMes: [{ mes: "2026-11", quantidade: 3 }],
    porDia: [{ dia: "2026-11-01", quantidade: 3 }],
    porParceiro: [
      { nome: "Parceiro A", valor: "135.30" },
      { nome: "Parceiro B", valor: "10.09" },
    ],
  });
  await expect(
    consultarDashboardAgenda(ctx, { agendaId: outra.primeira.id.toString() }),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    consultarDashboardAgenda(ctx, { agendaId: primeira.id.toString() }),
  ).resolves.toMatchObject({
    quantidade: 2,
    totalBruto: "110.19",
    porAgenda: [{ nome: "Agenda A", valor: "110.19" }],
    porProcedimento: [
      { nome: "Consulta", valor: "100.10" },
      { nome: "Retorno", valor: "10.09" },
    ],
    porMes: [{ mes: "2026-11", quantidade: 2 }],
    porParceiro: [
      { nome: "Parceiro A", valor: "100.10" },
      { nome: "Parceiro B", valor: "10.09" },
    ],
  });
  await expect(
    consultarDashboardAgenda(ctx, { ano: "2026" }),
  ).resolves.toMatchObject({
    porMes: [
      { mes: "2026-10", quantidade: 1 },
      { mes: "2026-11", quantidade: 3 },
      { mes: "2026-12", quantidade: 1 },
    ],
  });
});

it("calcula os indicadores de Atendimento com valor do registro, escopo, mês e agenda", async () => {
  const { ctx, primeira, segunda, falta, cancelado, registrar } =
    await preparar("dsh-atendimento");
  await registrar({ varios: true });
  await registrar({ semValor: true });
  await registrar({ local: segunda.id, valor: "35.20" });
  await registrar({ estado: cancelado.id });
  await registrar({ estado: falta.id });
  await registrar({ avulso: true });
  await registrar({ inicio: "2026-11-01T02:59:59Z" });
  const outra = await preparar("dsh-atendimento-outra");
  await outra.registrar();
  await expect(consultarDashboardAtendimento(ctx, {})).resolves.toEqual({
    filtro: { ano: "2026", mes: "11", agendaId: null },
    quantidade: 3,
    totalBruto: "145.39",
    porAgenda: [
      {
        id: segunda.id.toString(),
        nome: "Agenda B",
        cor: "#704DA5",
        valor: "35.20",
      },
      {
        id: primeira.id.toString(),
        nome: "Agenda A",
        cor: "#146A63",
        valor: "110.19",
      },
    ],
    porProcedimento: [
      { nome: "Consulta", valor: "135.30" },
      { nome: "Retorno", valor: "10.09" },
    ],
    porMes: [{ mes: "2026-11", quantidade: 3 }],
    porDia: [{ dia: "2026-11-01", quantidade: 3 }],
  });
  await expect(
    consultarDashboardAtendimento(ctx, {
      agendaId: primeira.id.toString(),
      ano: "2026",
      mes: "11",
    }),
  ).resolves.toMatchObject({
    quantidade: 2,
    totalBruto: "110.19",
    porAgenda: [{ nome: "Agenda A", valor: "110.19" }],
    porMes: [{ mes: "2026-11", quantidade: 2 }],
  });
  await expect(
    consultarDashboardAtendimento(ctx, { ano: "2026", mes: "02" }),
  ).resolves.toMatchObject({
    quantidade: 0,
    totalBruto: "0.00",
    porAgenda: [],
    porProcedimento: [],
    porMes: [],
  });
  await expect(
    consultarDashboardAtendimento({ ...ctx, permissoes: new Set() }, {}),
  ).rejects.toMatchObject({ status: 403 });
});
