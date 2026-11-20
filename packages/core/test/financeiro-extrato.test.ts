import {
  auditoria,
  banco,
  contaCaixa,
  extrato,
  grupo,
  lancamentoProfissionalAjuste,
  tipoContaCaixa,
  tipoExtrato,
  tipoPagamento,
  usuarioEscritorio,
  usuarioGrupo,
} from "@curciol/db/schema";
import { Money } from "@curciol/shared/money";
import { and, asc, eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { dbTeste } from "../../db/test/setup.ts";
import { criarProfissional } from "../../db/test/fixtures.ts";
import {
  criarConta,
  distribuirProfissionaisIgualmente,
} from "../src/financeiro/conta.service.ts";
import { salvarContaCaixa } from "../src/financeiro/conta-caixa.service.ts";
import {
  compensarExtratos,
  descompensarExtratos,
  editarMovimentoManual,
  estornarMovimentoManual,
  registrarMovimentoManual,
} from "../src/financeiro/extrato.service.ts";
import {
  ConfirmacaoDeAjuste,
  desquitarParcela,
  desquitarParcelaParcial,
  excluirConta,
  quitarParcela,
  quitarParcelaParcial,
} from "../src/financeiro/quitacao.service.ts";
import { parcelas, preparar } from "./financeiro-fixtures.ts";

async function fixture(nome: string) {
  const base = await preparar(nome);
  const { escritorioId, boleto } = base;
  base.ctx.agora = new Date("2026-11-20T15:00:00Z");
  const [dinheiro, bancario] = await dbTeste
    .insert(tipoContaCaixa)
    .values([
      { escritorioId, nome: "Dinheiro", codigo: "dinheiro" },
      { escritorioId, nome: "Banco", codigo: "banco" },
    ])
    .returning();
  const [principal, reserva] = await dbTeste
    .insert(contaCaixa)
    .values([
      {
        escritorioId,
        nome: "Principal",
        tipoContaCaixaId: dinheiro.id,
        dtInicial: "2026-11-01",
        saldoInicial: "0.00",
        saldo: "0.00",
      },
      {
        escritorioId,
        nome: "Reserva",
        tipoContaCaixaId: dinheiro.id,
        dtInicial: "2026-11-02",
        saldoInicial: "500.00",
        saldo: "500.00",
      },
    ])
    .returning();
  await dbTeste
    .insert(tipoExtrato)
    .values(
      (["receber", "pagar", "entrada", "saida", "transferencia"] as const).map(
        (codigo) => ({ escritorioId, codigo, nome: codigo }),
      ),
    );
  const [cheque] = await dbTeste
    .insert(tipoPagamento)
    .values({ escritorioId, codigo: "cheque", nome: "Cheque" })
    .returning();
  const dadosBaixa = {
    contaCaixaId: principal.id,
    tipoPagamentoId: boleto.id,
    dataBaixa: "2026-11-19",
  };
  return {
    ...base,
    principal,
    reserva,
    dinheiro,
    bancario,
    cheque,
    dadosBaixa,
  };
}

async function saldo(escritorioId: bigint, caixaId: bigint) {
  const [caixa] = await dbTeste
    .select()
    .from(contaCaixa)
    .where(
      and(
        eq(contaCaixa.escritorioId, escritorioId),
        eq(contaCaixa.id, caixaId),
      ),
    );
  return [caixa.saldo, caixa.saldoNaoCompensado];
}

it("06/RN-FIN-031 06/RN-FIN-033 06/RN-FIN-034 06/RN-FIN-040: parcial de 30, baixa de 80, estorno e saldos exatos", async () => {
  const { ctx, dados, escritorioId, boleto, dadosBaixa, principal } =
    await fixture("baixas-fluxo");
  const [a] = await criarConta(ctx, {
    ...dados,
    plano: {
      forma: "recorrente",
      valor: "100.00",
      quantidade: 2,
      vencimento: "2026-11-23",
      tipoPagamentoId: boleto.id,
    },
    profissionais: [{ ...dados.profissionais[0], valor: "200.00" }],
  });
  const [p1, p2] = await parcelas(escritorioId, a.id);
  const parcial = await quitarParcelaParcial(ctx, a.id, p1.id, {
    ...dadosBaixa,
    valor: "30.00",
  });
  expect(parcial.parcela).toMatchObject({
    saldo: "70.00",
    dtPagamento: null,
    extratoId: null,
  });
  expect(parcial.movimento.entradaValor).toBe("30.00");
  expect(await saldo(escritorioId, principal.id)).toEqual(["0.00", "30.00"]);
  const total = await quitarParcela(ctx, a.id, p1.id, {
    ...dadosBaixa,
    acrescimo: "10.00",
    compensado: true,
  });
  expect(total.movimento).toMatchObject({
    entradaValor: "80.00",
    dataCompensacao: "2026-11-19",
  });
  expect(total.conta).toMatchObject({ totalConta: "210.00", quitada: false });
  expect(total.parcela).toMatchObject({ valorTotal: "110.00", saldo: "0.00" });
  expect(await saldo(escritorioId, principal.id)).toEqual(["80.00", "30.00"]);
  const estorno = await desquitarParcela(
    ctx,
    a.id,
    p1.id,
    "Baixa em duplicidade",
  );
  expect(estorno.movimento).toMatchObject({
    saidaValor: "80.00",
    estornoDeId: total.movimento.id,
  });
  expect(estorno.parcela).toMatchObject({
    valorTotal: "100.00",
    acrescimo: "0.00",
    saldo: "70.00",
  });
  expect(estorno.conta.totalConta).toBe("200.00");
  expect(await saldo(escritorioId, principal.id)).toEqual(["0.00", "30.00"]);
  const segundaBaixa = await quitarParcela(ctx, a.id, p1.id, {
    ...dadosBaixa,
    compensado: true,
  });
  expect(segundaBaixa.movimento.entradaValor).toBe("70.00");
  await compensarExtratos(ctx, [parcial.movimento.id], "2026-11-20");
  expect(await saldo(escritorioId, principal.id)).toEqual(["100.00", "0.00"]);
  await descompensarExtratos(
    ctx,
    [segundaBaixa.movimento.id],
    "Conferência bancária",
  );
  expect(await saldo(escritorioId, principal.id)).toEqual(["30.00", "70.00"]);
  const desconto = await quitarParcela(ctx, a.id, p2.id, {
    ...dadosBaixa,
    desconto: "5.00",
    compensado: true,
  });
  expect(desconto.movimento.entradaValor).toBe("95.00");
  expect(desconto.conta.quitada).toBe(true);
  expect(await saldo(escritorioId, principal.id)).toEqual(["125.00", "70.00"]);
});

it("06/RN-FIN-030 06/RN-FIN-041 D-01: valida caixa, cheque e data e serializa duas quitações", async () => {
  const { ctx, dados, escritorioId, cheque, dadosBaixa, reserva } =
    await fixture("baixas-lock");
  const [a] = await criarConta(ctx, dados);
  const [p] = await parcelas(escritorioId, a.id);
  for (const valores of [
    { ...dadosBaixa, dataBaixa: "2026-11-21" },
    { ...dadosBaixa, dataBaixa: "2026-11-01", compensado: true },
    { ...dadosBaixa, compensado: true, caixaDataCompensacao: "2026-11-18" },
    { ...dadosBaixa, desconto: "100.01" },
    { ...dadosBaixa, acrescimo: "-0.01" },
    { ...dadosBaixa, tipoPagamentoId: cheque.id },
  ]) {
    await expect(quitarParcela(ctx, a.id, p.id, valores)).rejects.toMatchObject(
      { status: 422 },
    );
  }
  await dbTeste
    .update(contaCaixa)
    .set({ ativo: false })
    .where(
      and(
        eq(contaCaixa.escritorioId, escritorioId),
        eq(contaCaixa.id, reserva.id),
      ),
    );
  await expect(
    quitarParcela(ctx, a.id, p.id, { ...dadosBaixa, contaCaixaId: reserva.id }),
  ).rejects.toMatchObject({ status: 422 });
  await expect(
    quitarParcelaParcial(ctx, a.id, p.id, { ...dadosBaixa, valor: "100.00" }),
  ).rejects.toMatchObject({ status: 422 });
  const resultados = await Promise.allSettled([
    quitarParcela(ctx, a.id, p.id, dadosBaixa),
    quitarParcela(ctx, a.id, p.id, dadosBaixa),
  ]);
  expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(resultados.find((r) => r.status === "rejected")).toMatchObject({
    reason: { status: 409 },
  });
  expect(
    await dbTeste
      .select()
      .from(extrato)
      .where(eq(extrato.escritorioId, escritorioId)),
  ).toHaveLength(1);
});

it("06/RN-FIN-032: reparte descontos e exige confirmação para valor profissional negativo", async () => {
  const { ctx, dados, escritorioId, profissional, dadosBaixa } =
    await fixture("baixas-rateio");
  const p2 = await criarProfissional(dbTeste, escritorioId, {
    registroProfissional: "4562",
  });
  const p3 = await criarProfissional(dbTeste, escritorioId, {
    registroProfissional: "4563",
  });
  const divisoes = distribuirProfissionaisIgualmente("100.00", [
    profissional.id,
    p2.id,
    p3.id,
  ]);
  const [a] = await criarConta(ctx, { ...dados, profissionais: divisoes });
  const [p] = await parcelas(escritorioId, a.id);
  await expect(
    quitarParcela(ctx, a.id, p.id, { ...dadosBaixa, desconto: "10.00" }),
  ).rejects.toMatchObject({ status: 422 });
  await expect(
    quitarParcela(ctx, a.id, p.id, {
      ...dadosBaixa,
      desconto: "40.00",
      distribuicao: { modo: "profissional", pessoaId: profissional.id },
    }),
  ).rejects.toMatchObject({ status: 409 });
  await quitarParcela(ctx, a.id, p.id, {
    ...dadosBaixa,
    desconto: "10.00",
    distribuicao: { modo: "proporcional" },
  });
  const ajustes = await dbTeste
    .select()
    .from(lancamentoProfissionalAjuste)
    .where(eq(lancamentoProfissionalAjuste.escritorioId, escritorioId))
    .orderBy(asc(lancamentoProfissionalAjuste.id));
  expect(ajustes.map((p) => p.valor)).toEqual(["3.33", "3.33", "3.34"]);
});

it("06/RN-FIN-045: conta-corrente exige os dados bancários e dinheiro limpa esses campos", async () => {
  const { ctx, escritorioId, dinheiro, bancario } =
    await fixture("caixa-cadastro");
  const [instituicao] = await dbTeste
    .insert(banco)
    .values({ codigo: "123", nome: "Banco teste" })
    .returning();
  const dados = {
    nome: "Caixa",
    dtInicial: "2026-11-10",
    saldoInicial: "1.000,00",
    ativo: true,
  };
  await expect(
    salvarContaCaixa(ctx, { ...dados, tipoContaCaixaId: bancario.id }),
  ).rejects.toMatchObject({ status: 422 });
  const corrente = await salvarContaCaixa(ctx, {
    ...dados,
    tipoContaCaixaId: bancario.id,
    bancoId: instituicao.id,
    codigoAgencia: "10",
    codigoConta: "20",
  });
  expect(await saldo(escritorioId, corrente.id)).toEqual(["1000.00", "0.00"]);
  const alterada = await salvarContaCaixa(
    ctx,
    {
      ...dados,
      tipoContaCaixaId: dinheiro.id,
      bancoId: instituicao.id,
      codigoAgencia: "10",
      codigoConta: "20",
    },
    corrente.id,
  );
  expect(alterada).toMatchObject({
    bancoId: null,
    codigoAgencia: null,
    codigoConta: null,
  });
});

it("06/RN-FIN-050 06/RN-FIN-051 06/RN-FIN-052 06/RN-FIN-053 e D-07: preserva movimentos, sincroniza transferências e exige motivo", async () => {
  const { ctx, escritorioId, principal, reserva } =
    await fixture("extrato-fluxo");
  const [entrada] = await registrarMovimentoManual(ctx, {
    tipo: "entrada",
    contaCaixaId: principal.id,
    valor: "50.00",
  });
  expect(await saldo(escritorioId, principal.id)).toEqual(["0.00", "50.00"]);
  await editarMovimentoManual(ctx, entrada.id, { valor: "60.00" });
  expect(await saldo(escritorioId, principal.id)).toEqual(["0.00", "60.00"]);
  const semPermissao = { ...ctx, usuario: { ...ctx.usuario, isAdmin: false } };
  await expect(
    estornarMovimentoManual(semPermissao, entrada.id, "Ajuste"),
  ).rejects.toMatchObject({ status: 403 });
  await expect(
    estornarMovimentoManual(ctx, entrada.id, ""),
  ).rejects.toMatchObject({ status: 422 });
  await estornarMovimentoManual(ctx, entrada.id, "Ajuste");
  expect(await saldo(escritorioId, principal.id)).toEqual(["0.00", "0.00"]);
  const [origem, destino] = await registrarMovimentoManual(ctx, {
    tipo: "transferencia",
    contaCaixaId: principal.id,
    destinoId: reserva.id,
    valor: "40.00",
  });
  expect(origem.extratoVinculadoId).toBe(destino.id);
  expect(destino.extratoVinculadoId).toBe(origem.id);
  expect(await saldo(escritorioId, principal.id)).toEqual(["0.00", "-40.00"]);
  expect(await saldo(escritorioId, reserva.id)).toEqual(["500.00", "40.00"]);
  await compensarExtratos(ctx, [origem.id, destino.id], "20/11/2026");
  expect(await saldo(escritorioId, principal.id)).toEqual(["-40.00", "0.00"]);
  expect(await saldo(escritorioId, reserva.id)).toEqual(["540.00", "0.00"]);
  await expect(
    editarMovimentoManual(ctx, origem.id, { valor: "40.01" }),
  ).rejects.toMatchObject({ status: 409 });
  await descompensarExtratos(ctx, [destino.id], "Estorno de conciliação");
  expect(await saldo(escritorioId, reserva.id)).toEqual(["500.00", "40.00"]);
  await estornarMovimentoManual(ctx, origem.id, "Transferência indevida");
  expect(await saldo(escritorioId, principal.id)).toEqual(["0.00", "0.00"]);
  expect(await saldo(escritorioId, reserva.id)).toEqual(["500.00", "0.00"]);
  expect(
    await dbTeste
      .select()
      .from(auditoria)
      .where(eq(auditoria.escritorioId, escritorioId)),
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ entidade: "extrato", acao: "estornar" }),
    ]),
  );
});

it("06/RN-FIN-040: após 50 movimentos determinísticos o saldo coincide com a soma do extrato", async () => {
  const { ctx, escritorioId, principal } = await fixture("extrato-aleatorio");
  let estado = 71;
  for (let i = 0; i < 50; i++) {
    estado = (estado * 48271) % 2147483647;
    const tipo = estado % 3 === 0 ? "entrada" : "saida";
    const valor = Money.of(String(1 + (estado % 100_000)))
      .div("100")
      .toString();
    await registrarMovimentoManual(ctx, {
      tipo,
      valor,
      contaCaixaId: principal.id,
      dataCompensacao: estado % 2 === 0 ? "2026-11-20" : undefined,
    });
  }
  const movimentos = await dbTeste
    .select()
    .from(extrato)
    .where(
      and(
        eq(extrato.escritorioId, escritorioId),
        eq(extrato.contaCaixaId, principal.id),
      ),
    );
  expect(movimentos).toHaveLength(50);
  const somar = (compensado: boolean) =>
    movimentos
      .filter((m) => m.compensado === compensado)
      .reduce(
        (s, m) => s.plus(m.entradaValor).minus(m.saidaValor),
        Money.of("0"),
      )
      .toString();
  expect(await saldo(escritorioId, principal.id)).toEqual([
    somar(true),
    somar(false),
  ]);
});

it("06/RN-FIN-033 06/RN-FIN-034 06/RN-FIN-035: desconto parcial e estorno mantêm base e histórico", async () => {
  const { ctx, dados, escritorioId, dadosBaixa, principal } = await fixture(
    "baixas-desconto-parcial",
  );
  const [a] = await criarConta(ctx, dados);
  const [p] = await parcelas(escritorioId, a.id);
  const baixa = await quitarParcelaParcial(ctx, a.id, p.id, {
    ...dadosBaixa,
    valor: "30.00",
    desconto: "5.00",
  });
  expect(baixa.parcela).toMatchObject({ valorTotal: "95.00", saldo: "65.00" });
  expect(baixa.movimento).toMatchObject({
    entradaValor: "30.00",
    descontoBaixa: "5.00",
  });
  expect(await saldo(escritorioId, principal.id)).toEqual(["0.00", "30.00"]);
  await expect(
    excluirConta(ctx, a.id, "Cancelamento do serviço"),
  ).rejects.toMatchObject({ status: 409 });
  const estorno = await desquitarParcelaParcial(
    ctx,
    a.id,
    p.id,
    baixa.movimento.id,
    "Baixa na conta errada",
  );
  expect(estorno.parcela).toMatchObject({ valorTotal: "100.00", saldo: null });
  expect(await saldo(escritorioId, principal.id)).toEqual(["0.00", "0.00"]);
  const encerrada = await excluirConta(ctx, a.id, "Cancelamento do serviço");
  expect(encerrada).toMatchObject({
    motivoCancelamento: "Cancelamento do serviço",
    totalParcelas: 0,
  });
  expect(
    await dbTeste
      .select()
      .from(extrato)
      .where(eq(extrato.escritorioId, escritorioId)),
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: baixa.movimento.id,
        canceladoEm: ctx.agora,
      }),
      expect.objectContaining({
        id: estorno.movimento.id,
        estornoDeId: baixa.movimento.id,
      }),
    ]),
  );
});

it("06/RN-FIN-032: confirmação é temporária e vinculada à operação, com 5,00, 3,00 e 2,00 no rateio", async () => {
  const { ctx, dados, escritorioId, profissional, dadosBaixa } =
    await fixture("baixas-confirmacao");
  const p2 = await criarProfissional(dbTeste, escritorioId, {
    registroProfissional: "2411",
  });
  const p3 = await criarProfissional(dbTeste, escritorioId, {
    registroProfissional: "2412",
  });
  const profissionais = [
    { pessoaId: profissional.id, percentual: "50", valor: "50.00" },
    { pessoaId: p2.id, percentual: "30", valor: "30.00" },
    { pessoaId: p3.id, percentual: "20", valor: "20.00" },
  ];
  const [a] = await criarConta(ctx, { ...dados, profissionais });
  const [p] = await parcelas(escritorioId, a.id);
  const distribuir = { modo: "proporcional" as const };
  await quitarParcela(ctx, a.id, p.id, {
    ...dadosBaixa,
    desconto: "10.00",
    distribuicao: distribuir,
  });
  const ajustes = await dbTeste
    .select()
    .from(lancamentoProfissionalAjuste)
    .where(eq(lancamentoProfissionalAjuste.escritorioId, escritorioId))
    .orderBy(asc(lancamentoProfissionalAjuste.id));
  expect(ajustes.map((r) => r.valor)).toEqual(["5.00", "3.00", "2.00"]);
  const [b] = await criarConta(ctx, { ...dados, profissionais });
  const [q] = await parcelas(escritorioId, b.id);
  const baixa = {
    ...dadosBaixa,
    desconto: "40.00",
    distribuicao: { modo: "profissional" as const, pessoaId: p3.id },
  };
  let tokenConfirmacao: string;
  try {
    await quitarParcela(ctx, b.id, q.id, baixa);
    throw new Error("Confirmação esperada.");
  } catch (erro) {
    expect(erro).toBeInstanceOf(ConfirmacaoDeAjuste);
    if (!(erro instanceof ConfirmacaoDeAjuste)) throw erro;
    tokenConfirmacao = erro.tokenConfirmacao;
  }
  const expirada = {
    ...ctx,
    agora: new Date(ctx.agora.getTime() + 5 * 60_000),
  };
  await expect(
    quitarParcela(expirada, b.id, q.id, { ...baixa, tokenConfirmacao }),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    quitarParcela(ctx, b.id, q.id, {
      ...baixa,
      desconto: "39.00",
      tokenConfirmacao,
    }),
  ).rejects.toThrow("A confirmação expirou.");
  const confirmada = await quitarParcela(ctx, b.id, q.id, {
    ...baixa,
    tokenConfirmacao,
  });
  expect(confirmada.movimento.entradaValor).toBe("60.00");
  await desquitarParcela(ctx, b.id, q.id, "Renegociação");
  await expect(
    quitarParcela(ctx, b.id, q.id, { ...baixa, tokenConfirmacao }),
  ).rejects.toMatchObject({ status: 409 });
});

it("06/RN-FIN-040 06/RN-FIN-041: 1.250,05 e 80,00 viram 1.330,05 e zero após compensação", async () => {
  const { ctx, escritorioId, dinheiro } = await fixture("caixa-somas-exatas");
  const { id: contaCaixaId } = await salvarContaCaixa(ctx, {
    nome: "Operacional",
    tipoContaCaixaId: dinheiro.id,
    saldoInicial: "1000",
    dtInicial: "2026-11-01",
    ativo: true,
  });
  for (const [tipo, valor] of [
    ["entrada", "300.10"],
    ["saida", "50.05"],
  ] as const) {
    await registrarMovimentoManual(ctx, {
      tipo,
      valor,
      contaCaixaId,
      dataCompensacao: "2026-11-19",
    });
  }
  const [pendente] = await registrarMovimentoManual(ctx, {
    tipo: "entrada",
    valor: "80.00",
    contaCaixaId,
  });
  expect(await saldo(escritorioId, contaCaixaId)).toEqual(["1250.05", "80.00"]);
  await expect(
    compensarExtratos(ctx, [pendente.id], "21/11/2026"),
  ).rejects.toMatchObject({ status: 422 });
  await compensarExtratos(ctx, [pendente.id], "20/11/2026");
  expect(await saldo(escritorioId, contaCaixaId)).toEqual(["1330.05", "0.00"]);
});

it("D-07: exige a ação concedida e o grupo Financeiro no escritório", async () => {
  const { ctx, escritorioId, principal } = await fixture("baixas-permissoes");
  const [movimento] = await registrarMovimentoManual(ctx, {
    tipo: "entrada",
    contaCaixaId: principal.id,
    valor: "12.00",
    dataCompensacao: "2026-11-20",
  });
  const usuarioId = BigInt(ctx.usuario.id);
  await dbTeste.insert(usuarioEscritorio).values({ usuarioId, escritorioId });
  const contexto = {
    ...ctx,
    usuario: { ...ctx.usuario, isAdmin: false },
    permissoes: new Set(["financeiro:descompensar"]),
  };
  await expect(
    descompensarExtratos(contexto, [movimento.id], "Ajuste"),
  ).rejects.toMatchObject({ status: 403 });
  const [financeiro] = await dbTeste
    .insert(grupo)
    .values({ nome: "Financeiro", codigo: "financeiro" })
    .returning();
  await dbTeste
    .insert(usuarioGrupo)
    .values({ usuarioId, grupoId: financeiro.id });
  await expect(
    descompensarExtratos(
      { ...contexto, permissoes: new Set() },
      [movimento.id],
      "Ajuste",
    ),
  ).rejects.toMatchObject({ status: 403 });
  await expect(
    descompensarExtratos(contexto, [movimento.id], "Ajuste"),
  ).resolves.toMatchObject([{ compensado: false }]);
});
