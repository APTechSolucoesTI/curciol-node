import {
  auditoria,
  conta,
  contaProfissional,
  contratoPagamentoOpcao,
  contratoPagamentoParcela,
  lancamento,
  lancamentoProfissional,
  processo,
  requisicaoPagamento,
  tipoProcesso,
  tiposRequisicaoPagamento,
} from "@curciol/db/schema";
import { and, asc, eq, sql } from "drizzle-orm";
import { expect, it } from "vitest";
import {
  criarContratoTeste,
  criarProfissional,
} from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import { inativarPessoa } from "../src/pessoas/inativacao.service.ts";
import {
  alterarVencimentoParcela,
  cancelarParcelasEmAberto,
  criarConta,
  distribuirProfissionaisIgualmente,
  editarConta,
  editarParcelasEmAberto,
} from "../src/financeiro/conta.service.ts";
import { detalharConta } from "../src/financeiro/leitura.service.ts";
import { obterPreviaQuitacaoEmLote } from "../src/financeiro/lote.service.ts";
import { quitarParcela } from "../src/financeiro/quitacao.service.ts";

import { fixture, parcelas, preparar } from "./financeiro-fixtures.ts";

it("06/RN-FIN-001 06/RN-FIN-003 06/RN-FIN-021: valida campos, normaliza a moeda brasileira e cria parcela simples", async () => {
  const { ctx, dados, escritorioId } = await preparar("fin-conta-simples");
  await expect(
    criarConta(ctx, { ...dados, descricao: "" }),
  ).rejects.toMatchObject({ status: 422 });
  await expect(
    criarConta(ctx, { ...dados, plano: { ...dados.plano, valor: "10abc" } }),
  ).rejects.toMatchObject({ status: 422 });
  const [a] = await criarConta(ctx, {
    ...dados,
    plano: { ...dados.plano, valor: "R$ 1.234,56" },
    profissionais: [{ ...dados.profissionais[0], valor: "1234.56" }],
  });
  expect(a).toMatchObject({
    totalConta: "1234.56",
    totalParcelas: 1,
    dataEmissao: "2026-11-19",
    proximoVencimentoLancamento: "2026-09-15",
    quitada: false,
  });
  expect(await parcelas(escritorioId, a.id)).toMatchObject([
    {
      parcela: 1,
      valor: "1234.56",
      valorTotal: "1234.56",
      dtVencimento: "2026-09-15",
    },
  ]);
});

it("06/RN-FIN-002 06/RN-FIN-013: enumera documentos concorrentes e só aceita origens das gerações internas", async () => {
  const { ctx, dados, escritorioId, categoriaPagar } =
    await preparar("fin-conta-numero");
  const comOrigens = {
    ...dados,
    contratoId: 999n,
    processoId: 888n,
    requisicaoPagamentoId: 777n,
  };
  const sequencia = await Promise.all(
    Array.from({ length: 11 }, () => criarConta(ctx, comOrigens)),
  );
  expect(
    sequencia
      .flat()
      .map((a) => Number(a.numeroDocumento))
      .sort((a, b) => a - b),
  ).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  expect(sequencia[0][0]).toMatchObject({
    contratoId: null,
    processoId: null,
    requisicaoPagamentoId: null,
  });
  const pagar = {
    ...dados,
    tipo: "pagar" as const,
    categoriaContaId: categoriaPagar.id,
    tipoDocumentoFinanceiroId: undefined,
    profissionais: undefined,
  };
  await expect(criarConta(ctx, pagar)).rejects.toThrow(
    "O campo Número do documento é obrigatório.",
  );
  const [manual] = await criarConta(ctx, {
    ...pagar,
    numeroDocumento: "FAT-A",
  });
  expect(manual.numeroDocumento).toBe("FAT-A");
  await expect(
    criarConta(ctx, { ...pagar, numeroDocumento: "FAT-A" }),
  ).rejects.toMatchObject({ status: 409 });
  expect(await parcelas(escritorioId, manual.id)).toHaveLength(1);
  const copias = await criarConta(ctx, {
    ...pagar,
    numeroDocumento: "FAT-B",
    plano: { ...pagar.plano, repetirAteFimDoAno: true },
  });
  expect(copias.map((c) => c.numeroDocumento)).toEqual([
    "FAT-B",
    "FAT-B-02",
    "FAT-B-03",
    "FAT-B-04",
  ]);
});

it("preserva o documento da conta histórica e permite editar e quitar parcelas abertas", async () => {
  const { ctx, dados, escritorioId, categoriaPagar, dadosBaixa } =
    await fixture("fin-conta-historica");
  const pagar = {
    ...dados,
    tipo: "pagar" as const,
    categoriaContaId: categoriaPagar.id,
    tipoDocumentoFinanceiroId: undefined,
    profissionais: undefined,
    numeroDocumento: "FAT-042/2026",
  };
  const [original] = await criarConta(ctx, pagar);
  await dbTeste.execute(
    sql`update ${conta} set historica = true where escritorio_id = ${escritorioId} and id = ${original.id}`,
  );
  const [operacional] = await criarConta(ctx, pagar);
  expect(operacional).toMatchObject({
    historica: false,
    numeroDocumento: "FAT-042/2026",
  });
  await expect(criarConta(ctx, pagar)).rejects.toMatchObject({ status: 409 });
  const ficha = await detalharConta(ctx, "pagar", original.id);
  expect(ficha.conta).toMatchObject({
    historica: true,
    numeroDocumento: "FAT-042/2026",
  });
  expect(ficha.parcelas).toHaveLength(1);
  await editarConta(ctx, original.id, { descricao: "Alteração" });
  await alterarVencimentoParcela(
    ctx,
    original.id,
    ficha.parcelas[0].id,
    "2026-12-31",
  );
  await expect(
    obterPreviaQuitacaoEmLote(ctx, { contasIds: [original.id], tipo: "pagar" }),
  ).resolves.toMatchObject({ quantidade: 1 });
  await quitarParcela(ctx, original.id, ficha.parcelas[0].id, dadosBaixa);
  expect(await detalharConta(ctx, "pagar", original.id)).toMatchObject({
    conta: {
      descricao: "Alteração",
      numeroDocumento: "FAT-042/2026",
      quitada: true,
    },
    parcelas: [{ dtVencimento: "2026-12-31", dtPagamento: "2026-11-19" }],
  });
});

it("06/RN-FIN-004 D-04: repete em contas completas com números e vencimentos próprios", async () => {
  const { ctx, dados, escritorioId } = await preparar("fin-conta-copias");
  const contas = await criarConta(ctx, {
    ...dados,
    plano: { ...dados.plano, repetirAteFimDoAno: true },
  });
  expect(
    contas.map((a) => [a.numeroDocumento, a.proximoVencimentoLancamento]),
  ).toEqual([
    ["1", "2026-09-15"],
    ["2", "2026-10-15"],
    ["3", "2026-11-15"],
    ["4", "2026-12-15"],
  ]);
  const divisoes = await dbTeste
    .select()
    .from(contaProfissional)
    .where(eq(contaProfissional.escritorioId, escritorioId));
  expect(divisoes).toHaveLength(4);
  expect(divisoes.map((p) => p.valor)).toEqual([
    "100.00",
    "100.00",
    "100.00",
    "100.00",
  ]);
  const dezembro = await criarConta(ctx, {
    ...dados,
    plano: {
      ...dados.plano,
      vencimento: "2026-12-31",
      repetirAteFimDoAno: true,
    },
  });
  expect(dezembro).toHaveLength(1);
});

it("06/RN-FIN-005 06/RN-FIN-006: reparte centavos, corta o fim do mês e calcula 12 recorrências", async () => {
  const { ctx, dados, escritorioId, boleto } =
    await preparar("fin-conta-geracao");
  const [a] = await criarConta(ctx, {
    ...dados,
    plano: {
      forma: "parcelada",
      total: "1000.00",
      quantidade: 3,
      vencimento: "2026-01-31",
    },
    profissionais: [{ ...dados.profissionais[0], valor: "1000.00" }],
  });
  expect(
    (await parcelas(escritorioId, a.id)).map((p) => [p.valor, p.dtVencimento]),
  ).toEqual([
    ["333.33", "2026-01-31"],
    ["333.33", "2026-02-28"],
    ["333.34", "2026-03-31"],
  ]);
  const [r] = await criarConta(ctx, {
    ...dados,
    plano: {
      forma: "recorrente",
      valor: "500.00",
      quantidade: 12,
      vencimento: "2026-01-10",
      tipoPagamentoId: boleto.id,
    },
    profissionais: [{ ...dados.profissionais[0], valor: "6000.00" }],
  });
  expect(r).toMatchObject({ totalConta: "6000.00", totalParcelas: 12 });
  expect(
    (await parcelas(escritorioId, r.id)).map((p) => [p.valor, p.dtVencimento]),
  ).toEqual(
    Array.from({ length: 12 }, (_, i) => [
      "500.00",
      "2026-" + String(i + 1).padStart(2, "0") + "-10",
    ]),
  );
});

it("06/RN-FIN-005 06/RN-FIN-007 06/RN-FIN-008 06/RN-FIN-012: preserva pagas e campos de origem, com parcelas de 30,00", async () => {
  const { ctx, dados, escritorioId, boleto } = await preparar(
    "fin-conta-reconstruir",
  );
  const [a] = await criarConta(ctx, {
    ...dados,
    plano: {
      forma: "parcelada",
      total: "40.00",
      quantidade: 1,
      vencimento: "2026-01-10",
      tipoPagamentoId: boleto.id,
    },
    profissionais: [{ ...dados.profissionais[0], valor: "40.00" }],
  });
  const [paga] = await parcelas(escritorioId, a.id);
  await dbTeste
    .update(lancamento)
    .set({ dtPagamento: "2026-01-10" })
    .where(
      and(
        eq(lancamento.escritorioId, escritorioId),
        eq(lancamento.id, paga.id),
      ),
    );
  const contrato = await criarContratoTeste(dbTeste, escritorioId);
  const [opcao] = await dbTeste
    .insert(contratoPagamentoOpcao)
    .values({
      escritorioId,
      nome: "Pagamento de teste",
      descricao1: "Parcela única",
      descricaon: "Pagamento parcelado",
    })
    .returning();
  await dbTeste.insert(contratoPagamentoParcela).values({
    id: 321n,
    escritorioId,
    contratoId: contrato.id,
    contratoOpcaoPagamentoId: opcao.id,
  });
  await dbTeste.insert(lancamento).values({
    escritorioId,
    contaId: a.id,
    tipoPagamentoId: boleto.id,
    parcela: 2,
    dtVencimento: "2026-02-10",
    valor: "60.00",
    valorTotal: "60.00",
    contratoParcelaId: 321n,
    anteriorPublicacao: true,
    recebidoSemRepasse: "12.34",
  });
  const antes = await parcelas(escritorioId, a.id);
  const alteracao = {
    plano: {
      forma: "parcelada" as const,
      total: "100.00",
      quantidade: 3,
      vencimento: "2026-02-10",
      tipoPagamentoId: boleto.id,
    },
    profissionais: dados.profissionais,
    pessoaId: 999n,
    numeroDocumento: "TROCADO",
    dataEmissao: "2020-01-01",
  };
  const depois = await editarConta(ctx, a.id, alteracao);
  expect(depois).toMatchObject({
    pessoaId: a.pessoaId,
    numeroDocumento: a.numeroDocumento,
    dataEmissao: a.dataEmissao,
    totalConta: "100.00",
    totalParcelas: 3,
    proximoVencimentoLancamento: "2026-02-10",
  });
  expect(await parcelas(escritorioId, a.id)).toMatchObject([
    { id: paga.id, valor: "40.00", dtPagamento: "2026-01-10" },
    {
      id: antes[1].id,
      valor: "30.00",
      dtVencimento: "2026-02-10",
      contratoParcelaId: 321n,
      anteriorPublicacao: true,
      recebidoSemRepasse: "12.34",
    },
    { parcela: 3, valor: "30.00", dtVencimento: "2026-03-10" },
  ]);
});

it("06/RN-FIN-010 06/RN-FIN-011: valida os profissionais e entrega os centavos finais sem alterar divisões gravadas", async () => {
  const { ctx, dados, escritorioId, profissional, boleto } =
    await preparar("fin-conta-rateio");
  const segundo = await criarProfissional(dbTeste, escritorioId, {
    registroProfissional: "9472",
  });
  const terceiro = await criarProfissional(dbTeste, escritorioId, {
    registroProfissional: "9473",
  });
  const profissionais = [
    { pessoaId: profissional.id, valor: "333.33", percentual: "33.33" },
    { pessoaId: segundo.id, valor: "333.33", percentual: "33.33" },
    { pessoaId: terceiro.id, valor: "333.34", percentual: "33.34" },
  ];
  expect(
    distribuirProfissionaisIgualmente("1000.00", [
      profissional.id,
      segundo.id,
      terceiro.id,
    ]),
  ).toEqual(profissionais);
  const entrada = {
    ...dados,
    plano: {
      forma: "recorrente" as const,
      valor: "100.00",
      quantidade: 10,
      vencimento: "2026-01-10",
      tipoPagamentoId: boleto.id,
    },
    profissionais,
  };
  await expect(
    criarConta(ctx, { ...entrada, profissionais: [] }),
  ).rejects.toThrow("Informe pelo menos um profissional.");
  await expect(
    criarConta(ctx, {
      ...entrada,
      profissionais: [profissionais[0], profissionais[0]],
    }),
  ).rejects.toThrow("O mesmo profissional foi informado mais de uma vez.");
  const [a] = await criarConta(ctx, entrada);
  const [p] = await parcelas(escritorioId, a.id);
  const filtro = and(
    eq(lancamentoProfissional.escritorioId, escritorioId),
    eq(lancamentoProfissional.lancamentoId, p.id),
  );
  const rateio = await dbTeste
    .select()
    .from(lancamentoProfissional)
    .where(filtro)
    .orderBy(asc(lancamentoProfissional.id));
  expect(rateio.map((r) => r.valor)).toEqual(["33.33", "33.33", "33.34"]);
  await editarConta(ctx, a.id, { descricao: "Editado" });
  expect(
    await dbTeste
      .select()
      .from(lancamentoProfissional)
      .where(filtro)
      .orderBy(asc(lancamentoProfissional.id)),
  ).toEqual(rateio);
});

it("06/RN-FIN-020: recalcula as parcelas abertas no servidor e recusa ids alheios", async () => {
  const { ctx, dados, escritorioId } = await preparar("fin-conta-editar");
  const [a] = await criarConta(ctx, dados);
  const { tipoPagamentoId } = dados.plano;
  const linhas = [
    { valor: "35.00", vencimento: "2026-11-25", tipoPagamentoId },
    { valor: "65.00", vencimento: "2026-12-25", tipoPagamentoId },
  ];
  await expect(
    editarParcelasEmAberto(ctx, a.id, [linhas[0]]),
  ).rejects.toMatchObject({ status: 422 });
  await expect(
    editarParcelasEmAberto(ctx, a.id, [{ ...linhas[0], id: 999n }, linhas[1]]),
  ).rejects.toMatchObject({ status: 422 });
  expect(await editarParcelasEmAberto(ctx, a.id, linhas)).toMatchObject({
    totalConta: "100.00",
    totalParcelas: 2,
    proximoVencimentoLancamento: "2026-11-25",
  });
  expect(
    (await parcelas(escritorioId, a.id)).map((p) => [p.parcela, p.valor]),
  ).toEqual([
    [1, "35.00"],
    [2, "65.00"],
  ]);
  const [primeira, segunda] = await parcelas(escritorioId, a.id);
  await editarParcelasEmAberto(ctx, a.id, [
    { ...linhas[1], id: segunda.id },
    { ...linhas[0], id: primeira.id },
  ]);
  expect(
    (await parcelas(escritorioId, a.id)).map((p) => [p.id, p.parcela, p.valor]),
  ).toEqual([
    [segunda.id, 1, "65.00"],
    [primeira.id, 2, "35.00"],
  ]);
});

it("06/RN-FIN-009 06/RN-FIN-022 D-02 D-03: cancelar preserva pagas e bloqueia pagamento parcial atomicamente", async () => {
  const { ctx, dados, escritorioId, boleto } =
    await preparar("fin-conta-cancelar");
  const [a] = await criarConta(ctx, {
    ...dados,
    plano: {
      forma: "parcelada",
      total: "100.00",
      quantidade: 3,
      vencimento: "2026-11-25",
      tipoPagamentoId: boleto.id,
    },
  });
  const [paga, parcial, outra] = await parcelas(escritorioId, a.id);
  const filtro = (id: bigint) =>
    and(eq(lancamento.escritorioId, escritorioId), eq(lancamento.id, id));
  await dbTeste
    .update(lancamento)
    .set({ dtPagamento: "2026-11-19", saldo: "0.00" })
    .where(filtro(paga.id));
  await dbTeste
    .update(lancamento)
    .set({ saldo: "23.33" })
    .where(filtro(parcial.id));
  await expect(
    cancelarParcelasEmAberto(ctx, a.id, "Acordo revisto"),
  ).rejects.toMatchObject({
    status: 409,
    message: "Desquite o pagamento parcial antes",
  });
  expect((await parcelas(escritorioId, a.id))[2].canceladoEm).toBeNull();
  await dbTeste
    .update(lancamento)
    .set({ saldo: null })
    .where(filtro(parcial.id));
  expect(
    await cancelarParcelasEmAberto(ctx, a.id, "Acordo revisto"),
  ).toMatchObject({
    quitada: true,
    totalConta: "33.33",
    totalParcelas: 1,
    proximoVencimentoLancamento: null,
  });
  expect(await parcelas(escritorioId, a.id)).toMatchObject([
    { id: paga.id, canceladoEm: null },
    {
      id: parcial.id,
      canceladoEm: ctx.agora,
      canceladoPor: 1n,
      motivoCancelamento: "Acordo revisto",
    },
    {
      id: outra.id,
      canceladoEm: ctx.agora,
      canceladoPor: 1n,
      motivoCancelamento: "Acordo revisto",
    },
  ]);
  expect(
    await dbTeste
      .select()
      .from(auditoria)
      .where(
        and(
          eq(auditoria.escritorioId, escritorioId),
          eq(auditoria.entidade, "lancamento"),
        ),
      ),
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ entidadeId: String(outra.id) }),
    ]),
  );
  await expect(
    editarConta(ctx, a.id, { descricao: "Indevida" }),
  ).rejects.toThrow("Conta quitada, não é possível editar.");
});

it("06/RN-FIN-023: valida o vencimento, protege a data da baixa e o escritório", async () => {
  const { ctx, dados, escritorioId, categoriaPagar, cliente } = await preparar(
    "fin-conta-vencimento",
  );
  const outro = await preparar("fin-conta-outro");
  const [origem] = await criarConta(ctx, dados);
  const [recebida] = await parcelas(escritorioId, origem.id);
  const [judicial] = await dbTeste
    .insert(tipoProcesso)
    .values({ escritorioId, codigo: "JUDICIAL", nome: "Judicial" })
    .returning();
  const [processoOrigem] = await dbTeste
    .insert(processo)
    .values({ escritorioId, tipoProcessoId: judicial.id })
    .returning();
  const [tipoRequisicao] = await dbTeste
    .insert(tiposRequisicaoPagamento)
    .values({ escritorioId, codigo: "RPV", nome: "RPV" })
    .returning();
  const [requisicao] = await dbTeste
    .insert(requisicaoPagamento)
    .values({
      escritorioId,
      processoId: processoOrigem.id,
      tiposRequisicaoPagamentoId: tipoRequisicao.id,
    })
    .returning();
  const [destino] = await criarConta(ctx, {
    ...dados,
    tipo: "pagar",
    categoriaContaId: categoriaPagar.id,
    tipoDocumentoFinanceiroId: undefined,
    profissionais: undefined,
    pessoaId: cliente.id,
    numeroDocumento: "REP-A",
  });
  await dbTeste
    .update(conta)
    .set({
      contaOrigemId: origem.id,
      dataBaixaOrigem: "2026-11-18",
      requisicaoPagamentoId: requisicao.id,
    })
    .where(and(eq(conta.escritorioId, escritorioId), eq(conta.id, destino.id)));
  const [p] = await parcelas(escritorioId, destino.id);
  await expect(
    cancelarParcelasEmAberto(ctx, destino.id, "Revisão"),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    alterarVencimentoParcela(ctx, destino.id, p.id, "31/11/2026"),
  ).rejects.toMatchObject({ status: 422 });
  await expect(
    alterarVencimentoParcela(ctx, destino.id, p.id, "17/11/2026"),
  ).rejects.toThrow("O vencimento não pode ser anterior a 18/11/2026");
  await expect(
    alterarVencimentoParcela(outro.ctx, destino.id, p.id, "18/11/2026"),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    alterarVencimentoParcela(ctx, destino.id, recebida.id, "18/11/2026"),
  ).rejects.toMatchObject({ status: 404 });
  expect(
    await alterarVencimentoParcela(ctx, destino.id, p.id, "18/11/2026"),
  ).toMatchObject({
    proximoVencimentoLancamento: "2026-11-18",
  });
});

it("06/RN-FIN-007 06/RN-FIN-020: preserva o parcial ao reconstruir e reverte edição indevida", async () => {
  const { ctx, dados, escritorioId, boleto } =
    await preparar("fin-conta-parcial");
  const [a] = await criarConta(ctx, {
    ...dados,
    plano: {
      forma: "parcelada",
      total: "100.00",
      quantidade: 2,
      tipoPagamentoId: boleto.id,
    },
  });
  const [parcial] = await parcelas(escritorioId, a.id);
  await dbTeste
    .update(lancamento)
    .set({ saldo: "30.00" })
    .where(
      and(
        eq(lancamento.escritorioId, escritorioId),
        eq(lancamento.id, parcial.id),
      ),
    );
  await expect(
    editarConta(ctx, a.id, { plano: dados.plano }),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    editarParcelasEmAberto(ctx, a.id, [{ ...dados.plano, valor: "100.00" }]),
  ).rejects.toThrow(
    "A parcela 1 tem recebimento parcial e não pode ser removida.",
  );
  await editarConta(ctx, a.id, {
    plano: {
      forma: "parcelada",
      total: "100.00",
      quantidade: 3,
      tipoPagamentoId: boleto.id,
    },
  });
  expect(await parcelas(escritorioId, a.id)).toMatchObject([
    { id: parcial.id, parcela: 1, valor: "50.00", saldo: "30.00" },
    { parcela: 2, valor: "25.00" },
    { parcela: 3, valor: "25.00" },
  ]);
});

it("06/RN-FIN-022: cancelamento integral zera totais e preserva a conta ao inativar a pessoa", async () => {
  const { ctx, dados, escritorioId, cliente } = await preparar(
    "fin-conta-sem-abertas",
  );
  const [a] = await criarConta(ctx, dados);
  await expect(
    cancelarParcelasEmAberto(ctx, a.id, "Serviço cancelado"),
  ).resolves.toMatchObject({
    totalParcelas: 0,
    totalConta: "0.00",
    proximoVencimentoLancamento: null,
    quitada: false,
  });
  await expect(
    inativarPessoa(ctx, cliente.id, "cliente"),
  ).resolves.toMatchObject({
    inativada: true,
    usos: expect.arrayContaining(["contas"]),
  });
  expect(await parcelas(escritorioId, a.id)).toMatchObject([
    { motivoCancelamento: "Serviço cancelado" },
  ]);
});
