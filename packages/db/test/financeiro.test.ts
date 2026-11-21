import { eq, sql } from "drizzle-orm";
import { expect, it } from "vitest";
import {
  categoriaConta,
  conta,
  contaCaixa,
  extrato,
  financeiroConfiguracao,
  lancamento,
  tipoConta,
  tipoContaCaixa,
  tipoDocFinanceiroPadrao,
  tipoDocumentoFinanceiro,
  tipoExtrato,
  tipoPagamento,
} from "../src/schema/financeiro.ts";
import { criarCliente, criarEscritorio } from "./fixtures.ts";
import { dbTeste } from "./setup.ts";

it("instala o núcleo financeiro e mantém o fluxo de caixa como consulta", async () => {
  const tabelas = await dbTeste.execute<{ nome: string }>(
    sql`select table_name nome from information_schema.tables where table_schema = 'public'`,
  );
  const nomes = tabelas.map((v) => v.nome);
  expect(nomes).toEqual(
    expect.arrayContaining([
      "banco",
      "conta_caixa",
      "tipo_conta",
      "tipo_conta_caixa",
      "categoria_conta",
      "tipo_pagamento",
      "tipo_documento_financeiro",
      "tipo_doc_financeiro_padrao",
      "beneficiario_credito",
      "conta",
      "lancamento",
      "extrato",
      "tipo_extrato",
      "lote_pagamento",
      "lote_pagamento_item",
      "financeiro_configuracao",
      "lancamento_profissional",
      "lancamento_profissional_ajuste",
    ]),
  );
  expect(nomes).not.toContain("fluxo_caixa_analitico");
  expect(nomes).not.toContain("fluxo_caixa_sintetico");
  const colunas = await dbTeste.execute<{
    tabela: string;
    coluna: string;
    precisao: number | null;
    escala: number | null;
  }>(sql`
    select table_name tabela, column_name coluna, numeric_precision precisao, numeric_scale escala
    from information_schema.columns where table_schema = 'public'
  `);
  expect(colunas).toEqual(
    expect.arrayContaining([
      { tabela: "conta_caixa", coluna: "saldo", precisao: 14, escala: 2 },
      { tabela: "extrato", coluna: "entrada_valor", precisao: 14, escala: 2 },
      {
        tabela: "lancamento",
        coluna: "recebido_sem_repasse",
        precisao: 14,
        escala: 2,
      },
      {
        tabela: "lancamento",
        coluna: "anterior_publicacao",
        precisao: null,
        escala: null,
      },
      {
        tabela: "lancamento",
        coluna: "cancelado_em",
        precisao: null,
        escala: null,
      },
      {
        tabela: "lancamento",
        coluna: "motivo_cancelamento",
        precisao: null,
        escala: null,
      },
    ]),
  );
  expect(
    colunas.find((c) => c.tabela === "banco" && c.coluna === "escritorio_id"),
  ).toBeUndefined();
  const indices = await dbTeste.execute<{ definicao: string }>(
    sql`select indexdef definicao from pg_indexes where schemaname = 'public' and tablename in ('extrato','lancamento')`,
  );
  expect(
    indices.some((i) =>
      i.definicao.includes("(conta_caixa_id, data_compensacao)"),
    ),
  ).toBe(true);
  expect(
    indices.some((i) => i.definicao.includes("(escritorio_id, dt_vencimento)")),
  ).toBe(true);
});

async function preparar(codigo: string) {
  const escritorio = await criarEscritorio(dbTeste, { codigo });
  const escritorioId = escritorio.id;
  const cliente = await criarCliente(dbTeste, escritorioId);
  const [tipo] = await dbTeste
    .insert(tipoConta)
    .values({ escritorioId, codigo: "receber", nome: "Receber" })
    .returning();
  const [categoria] = await dbTeste
    .insert(categoriaConta)
    .values({ escritorioId, tipoContaId: tipo.id, nome: "Serviços" })
    .returning();
  const [padrao] = await dbTeste
    .insert(tipoDocFinanceiroPadrao)
    .values({ escritorioId, codigo: "manual", nome: "Manual" })
    .returning();
  const [documento] = await dbTeste
    .insert(tipoDocumentoFinanceiro)
    .values({
      escritorioId,
      tipoContaId: tipo.id,
      padraoId: padrao.id,
      nome: "Manual",
      codigo: "MAN",
    })
    .returning();
  const [tipoCaixa] = await dbTeste
    .insert(tipoContaCaixa)
    .values({ escritorioId, codigo: "dinheiro", nome: "Dinheiro" })
    .returning();
  const [caixa] = await dbTeste
    .insert(contaCaixa)
    .values({
      escritorioId,
      tipoContaCaixaId: tipoCaixa.id,
      nome: "Caixa",
      dtInicial: "2026-11-01",
      saldoInicial: "1234.56",
      saldo: "1234.56",
    })
    .returning();
  const [pagamento] = await dbTeste
    .insert(tipoPagamento)
    .values({ escritorioId, codigo: "pix", nome: "Pix" })
    .returning();
  const [movimento] = await dbTeste
    .insert(tipoExtrato)
    .values({ escritorioId, codigo: "receber", nome: "Receber" })
    .returning();
  return {
    escritorioId,
    cliente,
    tipo,
    categoria,
    documento,
    caixa,
    pagamento,
    movimento,
  };
}

it("D-05: caixa, conta, parcela e extrato impedem referências de outro escritório", async () => {
  const a = await preparar("financeiro-a");
  const b = await preparar("financeiro-b");
  const dados = {
    escritorioId: a.escritorioId,
    pessoaId: a.cliente.id,
    categoriaContaId: a.categoria.id,
    tipoContaId: a.tipo.id,
    tipoDocumentoFinanceiroId: a.documento.id,
    descricao: "Serviço de teste",
    totalConta: "1234.56",
    dataEmissao: "2026-11-20",
  };
  await expect(
    dbTeste.insert(conta).values({ ...dados, contaCaixaId: b.caixa.id }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
  const [local] = await dbTeste
    .insert(conta)
    .values({ ...dados, contaCaixaId: a.caixa.id })
    .returning();
  const parcela = {
    escritorioId: a.escritorioId,
    contaId: local.id,
    tipoPagamentoId: a.pagamento.id,
    dtVencimento: "2026-12-20",
    valor: "1234.56",
    valorTotal: "1234.56",
  };
  await expect(
    dbTeste
      .insert(lancamento)
      .values({
        ...parcela,
        escritorioId: b.escritorioId,
        tipoPagamentoId: b.pagamento.id,
      }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
  const [p] = await dbTeste.insert(lancamento).values(parcela).returning();
  await expect(
    dbTeste
      .insert(extrato)
      .values({
        escritorioId: b.escritorioId,
        contaCaixaId: b.caixa.id,
        tipoExtratoId: b.movimento.id,
        lancamentoId: p.id,
        entradaValor: "0.01",
        dataLancamento: "2026-11-20",
      }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
});

it("preserva o movimento original e grava o estorno em uma linha distinta", async () => {
  const a = await preparar("financeiro-estorno");
  const base = {
    escritorioId: a.escritorioId,
    contaCaixaId: a.caixa.id,
    tipoExtratoId: a.movimento.id,
    dataLancamento: "2026-11-20",
  };
  const [original] = await dbTeste
    .insert(extrato)
    .values({ ...base, entradaValor: "1234.56" })
    .returning();
  await expect(
    dbTeste.delete(extrato).where(eq(extrato.id, original.id)),
  ).rejects.toMatchObject({ cause: { code: "23514" } });
  const [reversao] = await dbTeste
    .insert(extrato)
    .values({ ...base, saidaValor: "1234.56", estornoDeId: original.id })
    .returning();
  expect(reversao).toMatchObject({
    saidaValor: "1234.56",
    estornoDeId: original.id,
  });
  expect(
    (
      await dbTeste
        .select()
        .from(extrato)
        .where(eq(extrato.escritorioId, a.escritorioId))
    ).map((m) => m.id),
  ).toHaveLength(2);
});

it("06/RN-FIN-100: configuração por escritório preserva padrão 16 e decimal 15,5", async () => {
  const a = await criarEscritorio(dbTeste, { codigo: "config-a" });
  const b = await criarEscritorio(dbTeste, { codigo: "config-b" });
  const [padrao, alterado] = await dbTeste
    .insert(financeiroConfiguracao)
    .values([
      { escritorioId: a.id },
      {
        escritorioId: b.id,
        pctNfPadrao: "15.5",
        repasseVencimentoTipo: "DIAS",
        repasseDiasVencimento: 999,
      },
    ])
    .returning();
  expect(padrao).toMatchObject({
    pctNfPadrao: "16.00000000",
    repasseVencimentoTipo: "ULTIMO_DIA_MES",
    repasseDiasVencimento: 0,
  });
  expect(alterado).toMatchObject({
    pctNfPadrao: "15.50000000",
    repasseDiasVencimento: 999,
  });
  await expect(
    dbTeste.insert(financeiroConfiguracao).values({ escritorioId: a.id }),
  ).rejects.toMatchObject({ cause: { code: "23505" } });
  await expect(
    dbTeste
      .update(financeiroConfiguracao)
      .set({ pctNfPadrao: "100.00000001" })
      .where(eq(financeiroConfiguracao.id, alterado.id)),
  ).rejects.toMatchObject({ cause: { code: "23514" } });
  await expect(
    dbTeste
      .update(financeiroConfiguracao)
      .set({ repasseDiasVencimento: 1000 })
      .where(eq(financeiroConfiguracao.id, alterado.id)),
  ).rejects.toMatchObject({ cause: { code: "23514" } });
});
