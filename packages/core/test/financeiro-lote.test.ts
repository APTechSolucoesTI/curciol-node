import {
  contaCaixa,
  extrato,
  lancamento,
  lotePagamento,
  lotePagamentoItemHistorico,
} from "@curciol/db/schema";
import { and, eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { dbTeste } from "../../db/test/setup.ts";
import { criarCliente } from "../../db/test/fixtures.ts";
import { criarConta } from "../src/financeiro/conta.service.ts";
import { compensarExtratos } from "../src/financeiro/extrato.service.ts";
import {
  agruparMovimentosDeLote,
  compensarEmLote,
  desfazerLote,
  obterLoteExtrato,
  obterPreviaQuitacaoEmLote,
  obterUltimoLoteDesfazivel,
  quitarEmLote,
} from "../src/financeiro/lote.service.ts";
import {
  desquitarParcela,
  quitarParcelaParcial,
} from "../src/financeiro/quitacao.service.ts";
import { fixture, parcelas, saldo } from "./financeiro-fixtures.ts";

it("06/RN-FIN-060 06/RN-FIN-071 06/RN-FIN-075: ignora cancelada, baixa o saldo 600 e registra uma linha por conta", async () => {
  const { ctx, escritorioId, dados, dadosBaixa, principal } =
    await fixture("lote-parcelas");
  const [a] = await criarConta(ctx, {
    ...dados,
    plano: {
      forma: "parcelada",
      total: "2000.00",
      quantidade: 2,
      vencimento: "2026-09-15",
    },
    profissionais: [{ ...dados.profissionais[0], valor: "2000.00" }],
  });
  const cliente = await criarCliente(dbTeste, escritorioId, {
    nome: "Segundo cliente",
  });
  const [b] = await criarConta(ctx, { ...dados, pessoaId: cliente.id });
  const [cancelada, aberta] = await parcelas(escritorioId, a.id);
  await dbTeste
    .update(lancamento)
    .set({ canceladoEm: ctx.agora })
    .where(
      and(
        eq(lancamento.escritorioId, escritorioId),
        eq(lancamento.id, cancelada.id),
      ),
    );
  await quitarParcelaParcial(ctx, a.id, aberta.id, {
    ...dadosBaixa,
    valor: "400.00",
  });
  expect(
    await obterPreviaQuitacaoEmLote(ctx, {
      contasIds: [a.id, b.id],
      tipo: "receber",
    }),
  ).toMatchObject({
    total: "700.00",
    quantidade: 2,
    tipoPagamentoId: dadosBaixa.tipoPagamentoId,
  });
  const lote = await quitarEmLote(ctx, {
    ...dadosBaixa,
    contasIds: [b.id, a.id, a.id],
    tipo: "receber",
    historico: "Conferência",
  });
  expect(lote).toMatchObject({
    total: "700.00",
    quantidade: 2,
    pessoaId: null,
  });
  const [itemHistorico] = await dbTeste
    .insert(lotePagamentoItemHistorico)
    .values({
      escritorioId,
      lotePagamentoId: lote.id,
      lancamentoId: 920n,
      extratoId: 921n,
      valor: "24.30",
    })
    .returning();
  const vista = await obterLoteExtrato(ctx, lote.id);
  expect(vista.itensHistoricos).toEqual([
    {
      id: itemHistorico.id,
      lancamentoId: 920n,
      extratoId: 921n,
      valor: "24.30",
    },
  ]);
  expect(vista.resumo).toMatchObject({ quantidade: 2, entradaValor: "700.00" });
  expect(vista.linhas.map((linha) => linha.movimento.entradaValor)).toEqual([
    "600.00",
    "100.00",
  ]);
  expect(vista.linhas[0].movimento.historico).toContain(" - Conferência");
  expect(await obterLoteExtrato(ctx, lote.id, cliente.id)).toMatchObject({
    linhas: [{ pessoaId: cliente.id }],
    itensHistoricos: [],
  });
  expect(await parcelas(escritorioId, a.id)).toMatchObject([
    { id: cancelada.id, dtPagamento: null },
    { id: aberta.id, dtPagamento: dadosBaixa.dataBaixa, valorTotal: "1000.00" },
  ]);
  expect(await saldo(escritorioId, principal.id)).toEqual(["0.00", "1100.00"]);
  await desfazerLote(ctx, "receber", lote.id, "Revisão");
  expect((await obterLoteExtrato(ctx, lote.id)).itensHistoricos).toEqual(
    vista.itensHistoricos,
  );
  expect((await parcelas(escritorioId, a.id))[1]).toMatchObject({
    dtPagamento: null,
    saldo: "600.00",
  });
  expect(await saldo(escritorioId, principal.id)).toEqual(["0.00", "400.00"]);
});

it("06/RN-FIN-070 06/RN-FIN-072 06/RN-FIN-073: agrupa só as linhas filtradas e desfaz na ordem das ações", async () => {
  const { ctx, dados, dadosBaixa, escritorioId, principal } =
    await fixture("lote-compensacao");
  const [a] = await criarConta(ctx, dados);
  const [b] = await criarConta(ctx, dados);
  const [p] = await parcelas(escritorioId, a.id);
  const parcial = await quitarParcelaParcial(ctx, a.id, p.id, {
    ...dadosBaixa,
    valor: "30.00",
  });
  const lote = await quitarEmLote(ctx, {
    ...dadosBaixa,
    contasIds: [a.id, b.id],
    tipo: "receber",
  });
  const vista = await obterLoteExtrato(ctx, lote.id);
  const movimentos = vista.linhas.map((linha) => linha.movimento);
  await compensarExtratos(ctx, [movimentos[0].id], "2026-11-19");
  const parcialVista = await obterLoteExtrato(ctx, lote.id);
  expect(parcialVista.resumo).toMatchObject({
    situacao: "P",
    dataCompensacao: null,
    entradaValor: "170.00",
  });
  const agrupadas = agruparMovimentosDeLote(
    [parcial.movimento, parcialVista.linhas[0].movimento],
    [lote],
  );
  expect(agrupadas.map((m) => [m.quantidade, m.entradaValor])).toEqual([
    [1, "30.00"],
    [1, "70.00"],
  ]);
  await expect(
    compensarEmLote(ctx, {
      contasIds: [a.id, b.id],
      tipo: "receber",
      data: "2026-11-18",
    }),
  ).rejects.toMatchObject({ status: 422 });
  await dbTeste
    .update(contaCaixa)
    .set({ ativo: false })
    .where(
      and(
        eq(contaCaixa.escritorioId, escritorioId),
        eq(contaCaixa.id, principal.id),
      ),
    );
  const comp = await compensarEmLote(ctx, {
    contasIds: [a.id, b.id],
    tipo: "receber",
    data: "2026-11-20",
  });
  expect(comp).toMatchObject({
    acao: "compensar",
    quantidade: 2,
    total: "130.00",
  });
  expect((await obterLoteExtrato(ctx, lote.id)).resumo).toMatchObject({
    situacao: "S",
    dataCompensacao: "2026-11-20",
  });
  await expect(
    desfazerLote(ctx, "receber", lote.id, "Revisão"),
  ).rejects.toMatchObject({ status: 409 });
  await desfazerLote(ctx, "receber", comp.id, "Revisão");
  await expect(
    desfazerLote(ctx, "receber", lote.id, "Revisão"),
  ).rejects.toMatchObject({ status: 409 });
  expect(await saldo(escritorioId, principal.id)).toEqual(["70.00", "130.00"]);
});

it("06/RN-FIN-073 06/RN-FIN-074: prazo de 30 minutos, autor, tela e escritório", async () => {
  const { ctx, dados, dadosBaixa, escritorioId } = await fixture("lote-prazo");
  const [a] = await criarConta(ctx, dados);
  const [p] = await parcelas(escritorioId, a.id);
  const lote = await quitarEmLote(ctx, {
    ...dadosBaixa,
    contasIds: [a.id],
    tipo: "receber",
  });
  expect(await obterUltimoLoteDesfazivel(ctx, "receber")).toMatchObject({
    lote: { id: lote.id },
    minutosRestantes: 30,
  });
  expect(await obterUltimoLoteDesfazivel(ctx, "pagar")).toBeNull();
  expect(
    await obterUltimoLoteDesfazivel(
      { ...ctx, usuario: { ...ctx.usuario, id: 999 } },
      "receber",
    ),
  ).toBeNull();
  const outro = await fixture("lote-prazo-outro");
  await expect(obterLoteExtrato(outro.ctx, lote.id)).rejects.toMatchObject({
    status: 404,
  });
  const ultimoSegundo = {
    ...ctx,
    agora: new Date(ctx.agora.getTime() + 1_799_999),
  };
  expect(
    await obterUltimoLoteDesfazivel(ultimoSegundo, "receber"),
  ).toMatchObject({ minutosRestantes: 1 });
  const expirado = { ...ctx, agora: new Date(ctx.agora.getTime() + 1_800_000) };
  expect(await obterUltimoLoteDesfazivel(expirado, "receber")).toBeNull();
  await expect(
    desfazerLote(expirado, "receber", lote.id, "Revisão"),
  ).rejects.toMatchObject({ status: 409 });
  await desquitarParcela(expirado, a.id, p.id, "Baixa incorreta");
  expect(
    await dbTeste
      .select()
      .from(extrato)
      .where(eq(extrato.escritorioId, escritorioId)),
  ).toHaveLength(2);
});

it("06/RN-FIN-071: caixa, data, tipo e cheque validados antes de gravar qualquer lote", async () => {
  const { ctx, dados, dadosBaixa, escritorioId, cheque } =
    await fixture("lote-validacoes");
  const [a] = await criarConta(ctx, dados);
  const entrada = {
    ...dadosBaixa,
    contasIds: [a.id],
    tipo: "receber" as const,
  };
  await expect(
    quitarEmLote(ctx, { ...entrada, contaCaixaId: 999n }),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    quitarEmLote(ctx, { ...entrada, dataBaixa: "2026-11-21" }),
  ).rejects.toMatchObject({ status: 422 });
  await expect(
    quitarEmLote(ctx, { ...entrada, tipo: "pagar" }),
  ).rejects.toMatchObject({ status: 422 });
  await expect(
    quitarEmLote(ctx, { ...entrada, tipoPagamentoId: cheque.id }),
  ).rejects.toMatchObject({ status: 422 });
  expect(
    await dbTeste
      .select()
      .from(lotePagamento)
      .where(eq(lotePagamento.escritorioId, escritorioId)),
  ).toEqual([]);
});

it("06/RN-FIN-071: duas quitações simultâneas de uma única parcela não duplicam o lote", async () => {
  const { ctx, dados, dadosBaixa, escritorioId } =
    await fixture("lote-concorrencia");
  const [a] = await criarConta(ctx, dados);
  const entrada = {
    ...dadosBaixa,
    contasIds: [a.id],
    tipo: "receber" as const,
  };
  const resultados = await Promise.allSettled([
    quitarEmLote(ctx, entrada),
    quitarEmLote(ctx, entrada),
  ]);
  expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(resultados.find((r) => r.status === "rejected")).toMatchObject({
    reason: { status: 409 },
  });
  expect(
    await dbTeste
      .select()
      .from(lotePagamento)
      .where(eq(lotePagamento.escritorioId, escritorioId)),
  ).toHaveLength(1);
});
