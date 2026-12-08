import { contaCaixa, extrato } from "@curciol/db/schema";
import { and, eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { dbTeste } from "../../db/test/setup.ts";
import {
  salvarContaCaixa,
  conferirSaldos,
} from "../src/financeiro/conta-caixa.service.ts";
import {
  criarConta,
  cancelarParcelasEmAberto,
} from "../src/financeiro/conta.service.ts";
import { registrarMovimentoManual } from "../src/financeiro/extrato.service.ts";
import {
  fluxoAnalitico,
  fluxoSintetico,
  dashboardCaixas,
  dashboardContas,
  dashboardBaixas,
} from "../src/financeiro/fluxo.service.ts";
import {
  quitarParcelaParcial,
  quitarParcela,
  desquitarParcela,
} from "../src/financeiro/quitacao.service.ts";
import { fixture, parcelas } from "./financeiro-fixtures.ts";

const periodo = { inicio: "2026-11-01", fim: "2026-12-31" };

it("06/RN-FIN-080 06/RN-FIN-081: 1000 mais 300 menos 500 em ordem cronológica", async () => {
  const { ctx, dados, categoriaPagar, documentoPagar, dinheiro, principal } =
    await fixture("fluxo-projecao");
  const caixa = principal;
  await salvarContaCaixa(
    ctx,
    {
      nome: caixa.nome,
      tipoContaCaixaId: dinheiro.id,
      dtInicial: caixa.dtInicial,
      saldoInicial: "500",
      ativo: true,
    },
    caixa.id,
  );
  await criarConta(ctx, {
    ...dados,
    tipo: "pagar",
    categoriaContaId: categoriaPagar.id,
    tipoDocumentoFinanceiroId: documentoPagar.id,
    numeroDocumento: "DESP",
    profissionais: undefined,
    plano: { ...dados.plano, valor: "500", vencimento: "2026-12-22" },
  });
  await criarConta(ctx, {
    ...dados,
    profissionais: [{ ...dados.profissionais[0], valor: "300" }],
    plano: { ...dados.plano, valor: "300", vencimento: "2026-12-20" },
  });
  const a = await fluxoAnalitico(ctx, periodo);
  const s = await fluxoSintetico(ctx, periodo);
  expect(a.saldoCaixas).toBe("1000.00");
  expect(
    a.linhas
      .filter((l) => l.dia !== null)
      .map(({ dia, saldo }) => [dia, saldo]),
  ).toEqual([
    ["2026-12-20", "1300.00"],
    ["2026-12-22", "800.00"],
  ]);
  expect(
    s.linhas
      .filter((l) => l.dia !== null)
      .map(({ dia, saldo }) => [dia, saldo]),
  ).toEqual([
    ["2026-12-20", "1300.00"],
    ["2026-12-22", "800.00"],
  ]);
  const recorte = await fluxoSintetico(ctx, {
    inicio: "2026-12-21",
    fim: "2026-12-22",
  });
  expect(recorte).toMatchObject({
    saldoCaixas: "1000.00",
    saldoInicial: "1300.00",
    saldoFinal: "800.00",
  });
  expect(recorte.linhas.filter((linha) => linha.dia !== null)).toMatchObject([
    { dia: "2026-12-22", saldo: "800.00" },
  ]);
});

it("06/RN-FIN-082 D-06: projeta saldo parcial e prevê o extrato sem contar o valor integral novamente", async () => {
  const { ctx, dados, escritorioId, dadosBaixa, principal } =
    await fixture("fluxo-parcial");
  const [a] = await criarConta(ctx, dados);
  const [b] = await criarConta(ctx, {
    ...dados,
    plano: { ...dados.plano, vencimento: "2026-12-15" },
  });
  const [c] = await criarConta(ctx, {
    ...dados,
    plano: { ...dados.plano, vencimento: "2026-12-14" },
  });
  const [p] = await parcelas(escritorioId, a.id);
  const [q] = await parcelas(escritorioId, b.id);
  await cancelarParcelasEmAberto(ctx, c.id, "Sem cobrança");
  await quitarParcelaParcial(ctx, a.id, p.id, {
    ...dadosBaixa,
    valor: "30",
    compensado: true,
  });
  await quitarParcelaParcial(ctx, b.id, q.id, { ...dadosBaixa, valor: "40" });
  await registrarMovimentoManual(ctx, {
    tipo: "saida",
    contaCaixaId: principal.id,
    valor: "5",
    dataPrevisaoCompensacao: "2026-12-15",
  });
  const outro = await fixture("fluxo-outro");
  await criarConta(outro.ctx, outro.dados);
  const analitico = await fluxoAnalitico(ctx, periodo);
  expect(analitico.linhas[0]).toMatchObject({
    historico: "Atrasados",
    entradaValor: "70.00",
    saidaValor: "0.00",
  });
  const sintetico = await fluxoSintetico(ctx, periodo);
  expect(
    sintetico.linhas.find((linha) => linha.dia === "2026-11-30"),
  ).toMatchObject({
    entradaValor: "0.00",
    saidaValor: "70.00",
    saldo: "530.00",
  });
  expect(
    sintetico.linhas.find((linha) => linha.dia === "2026-12-15"),
  ).toMatchObject({
    dia: "2026-12-15",
    entradaValor: "100.00",
    saidaValor: "5.00",
    saldo: "625.00",
  });
  expect(analitico.linhas.filter((l) => l.dia === "2026-12-15")).toHaveLength(
    3,
  );
});

it("06/RN-FIN-081 D-06: indicadores por período e categoria, com zeros no período vazio", async () => {
  const { ctx, dados, escritorioId, dadosBaixa, principal } =
    await fixture("fluxo-dashboard");
  const [a] = await criarConta(ctx, {
    ...dados,
    plano: { ...dados.plano, vencimento: "2026-11-19" },
  });
  await criarConta(ctx, {
    ...dados,
    plano: { ...dados.plano, vencimento: "2026-11-20" },
  });
  const [c] = await criarConta(ctx, {
    ...dados,
    plano: { ...dados.plano, vencimento: "2026-12-20" },
  });
  await cancelarParcelasEmAberto(ctx, c.id, "Sem cobrança");
  const [p] = await parcelas(escritorioId, a.id);
  await quitarParcelaParcial(ctx, a.id, p.id, {
    ...dadosBaixa,
    valor: "30",
    compensado: true,
  });
  await registrarMovimentoManual(ctx, {
    tipo: "saida",
    contaCaixaId: principal.id,
    valor: "5",
  });
  const [d] = await criarConta(ctx, dados);
  const [q] = await parcelas(escritorioId, d.id);
  await quitarParcela(ctx, d.id, q.id, dadosBaixa);
  await desquitarParcela(ctx, d.id, q.id, "Baixa duplicada");
  const abertas = await dashboardContas(ctx, "receber", periodo);
  expect(abertas).toMatchObject({
    vencidas: "70.00",
    aVencer: "100.00",
    total: "170.00",
    porCategoria: [{ nome: "Serviços", valor: "170.00" }],
  });
  expect(await dashboardBaixas(ctx, "receber", periodo)).toMatchObject({
    compensado: "30.00",
    pendente: "0.00",
    total: "30.00",
  });
  expect(await dashboardBaixas(ctx, "pagar", periodo)).toMatchObject({
    compensado: "0.00",
    pendente: "5.00",
    total: "5.00",
  });
  expect(await dashboardCaixas(ctx)).toMatchObject({
    saldo: "530.00",
    saldoNaoCompensado: "-5.00",
  });
  const vazio = { inicio: "2027-08-01", fim: "2027-09-01" };
  expect(await dashboardContas(ctx, "receber", vazio)).toMatchObject({
    total: "0.00",
    vencidas: "0.00",
    aVencer: "0.00",
  });
  expect(await dashboardBaixas(ctx, "receber", vazio)).toMatchObject({
    total: "0.00",
    compensado: "0.00",
    pendente: "0.00",
  });
});

it("13/RN-PERF-004: confere por escritório sem sobrescrever um saldo divergente", async () => {
  const { ctx, principal, escritorioId } = await fixture("fluxo-conferir");
  const outro = await fixture("fluxo-conferir-outro");
  await registrarMovimentoManual(ctx, {
    tipo: "entrada",
    contaCaixaId: principal.id,
    valor: "80.00",
  });
  expect(await conferirSaldos(dbTeste, escritorioId)).toEqual([]);
  await dbTeste
    .update(contaCaixa)
    .set({ saldoNaoCompensado: "1.00" })
    .where(
      and(
        eq(contaCaixa.escritorioId, escritorioId),
        eq(contaCaixa.id, principal.id),
      ),
    );
  expect(await conferirSaldos(dbTeste, escritorioId)).toMatchObject([
    {
      contaCaixaId: principal.id,
      gravado: { saldoNaoCompensado: "1.00" },
      calculado: { saldoNaoCompensado: "80.00" },
    },
  ]);
  expect(await conferirSaldos(dbTeste, outro.escritorioId)).toEqual([]);
  expect((await dashboardCaixas(ctx)).saldoNaoCompensado).toBe("1.00");
});

it("06/RN-FIN-081 D-06: séries diárias de baixas reconciliam por base de data e escritório", async () => {
  const { ctx, principal } = await fixture("dashboard-serie");
  const outro = await fixture("dashboard-serie-outro");
  for (const tipo of ["entrada", "saida"] as const) {
    const [movimento] = await registrarMovimentoManual(ctx, {
      tipo,
      contaCaixaId: principal.id,
      valor: "12.35",
      dataCompensacao: "2026-11-19",
    });
    await dbTeste
      .update(extrato)
      .set({ dataLancamento: "2026-11-18" })
      .where(
        and(
          eq(extrato.id, BigInt(movimento.id)),
          eq(extrato.escritorioId, BigInt(ctx.escritorioId)),
        ),
      );
    await registrarMovimentoManual(ctx, {
      tipo,
      contaCaixaId: principal.id,
      valor: "7.65",
    });
    await registrarMovimentoManual(outro.ctx, {
      tipo,
      contaCaixaId: outro.principal.id,
      valor: "50.00",
      dataCompensacao: "2026-11-19",
    });
    const natureza = tipo === "entrada" ? "receber" : "pagar";
    expect(await dashboardBaixas(ctx, natureza, periodo)).toMatchObject({
      compensado: "12.35",
      pendente: "7.65",
      total: "20.00",
      seriesCompensadas: {
        porCategoria: [{ nome: "Sem categoria", valor: "12.35" }],
        porMes: [{ mes: "2026-11", valor: "12.35" }],
        porDia: [{ dia: "2026-11-18", valor: "12.35" }],
      },
    });
    expect(
      await dashboardBaixas(ctx, natureza, periodo, "compensacao"),
    ).toMatchObject({
      compensado: "12.35",
      pendente: "0.00",
      seriesCompensadas: { porDia: [{ dia: "2026-11-19", valor: "12.35" }] },
    });
    await expect(
      dashboardBaixas(ctx, natureza, null, "compensacao"),
    ).resolves.toMatchObject({ total: "12.35", pendente: "0.00" });
    await expect(
      dashboardBaixas(ctx, natureza, null, "lancamento"),
    ).resolves.toMatchObject({ total: "20.00" });
  }
});
