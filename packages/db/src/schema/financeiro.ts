import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  varchar,
  type PgTableExtraConfigValue,
} from "drizzle-orm/pg-core";
import {
  colunasAuditoria,
  dinheiro,
  escritorioId,
  exclusaoLogica,
  identidade,
  percentual,
  referenciaLocal,
} from "./_comum.ts";
import { agendamento } from "./agenda.ts";
import { atendimento } from "./atendimento.ts";
import { contrato, contratoPagamentoParcela } from "./contratos.ts";
import { escritorio } from "./plataforma.ts";
import { pessoa } from "./pessoas.ts";
import { processo } from "./processos.ts";
import { requisicaoPagamento } from "./requisicoes-pagamento.ts";

const id = (nome: string) => bigint(nome, { mode: "bigint" });
const escritorioLocal = () => escritorioId().references(() => escritorio.id);
const cancelamento = () => ({
  canceladoEm: timestamp("cancelado_em", { withTimezone: true }),
  canceladoPor: id("cancelado_por"),
  motivoCancelamento: varchar("motivo_cancelamento", { length: 300 }),
});

export const banco = pgTable("banco", {
  id: identidade(),
  codigo: varchar("codigo", { length: 10 }).notNull().unique(),
  nome: varchar("nome", { length: 255 }).notNull(),
  excluidoEm: exclusaoLogica(),
  ...colunasAuditoria(),
});

export const tipoConta = pgTable(
  "tipo_conta",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    codigo: text("codigo", { enum: ["receber", "pagar", "ambos"] }).notNull(),
    nome: text("nome").notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique().on(t.escritorioId, t.codigo),
    check(
      "tipo_conta_codigo_ck",
      sql`${t.codigo} in ('receber', 'pagar', 'ambos')`,
    ),
  ],
);

export const tipoContaCaixa = pgTable(
  "tipo_conta_caixa",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    codigo: text("codigo", { enum: ["banco", "dinheiro"] }).notNull(),
    nome: varchar("nome", { length: 255 }).notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique().on(t.escritorioId, t.codigo),
    check(
      "tipo_conta_caixa_codigo_ck",
      sql`${t.codigo} in ('banco', 'dinheiro')`,
    ),
  ],
);

export const tipoPagamento = pgTable(
  "tipo_pagamento",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    codigo: text("codigo").notNull(),
    nome: text("nome").notNull(),
    ativo: boolean("ativo").default(true).notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique().on(t.escritorioId, t.codigo),
  ],
);

export const tipoDocFinanceiroPadrao = pgTable(
  "tipo_doc_financeiro_padrao",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    codigo: text("codigo").notNull(),
    nome: varchar("nome", { length: 30 }).notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("tipo_doc_padrao_escritorio_id_unique").on(t.escritorioId, t.id),
    unique("tipo_doc_padrao_codigo_unique").on(t.escritorioId, t.codigo),
  ],
);

export const tipoExtrato = pgTable(
  "tipo_extrato",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    codigo: text("codigo", {
      enum: ["receber", "pagar", "transferencia", "entrada", "saida"],
    }).notNull(),
    nome: varchar("nome", { length: 50 }).notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique().on(t.escritorioId, t.codigo),
    check(
      "tipo_extrato_codigo_ck",
      sql`${t.codigo} in ('receber', 'pagar', 'transferencia', 'entrada', 'saida')`,
    ),
  ],
);

export const categoriaConta = pgTable(
  "categoria_conta",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    tipoContaId: id("tipo_conta_id").notNull(),
    nome: text("nome").notNull(),
    codigo: text("codigo"),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique().on(t.escritorioId, t.codigo),
    referenciaLocal("categoria_conta_tipo_fk", t, t.tipoContaId, tipoConta),
    index("categoria_conta_tipo_idx").on(t.escritorioId, t.tipoContaId),
    index("categoria_conta_nome_idx").on(t.escritorioId, t.nome),
  ],
);

export const tipoDocumentoFinanceiro = pgTable(
  "tipo_documento_financeiro",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    tipoContaId: id("tipo_conta_id").notNull(),
    padraoId: id("padrao_id").notNull(),
    codigo: varchar("codigo", { length: 4 }).notNull(),
    nome: varchar("nome", { length: 255 }).notNull(),
    geraCodigo: boolean("gera_codigo").default(false).notNull(),
    ultimoNumero: bigint("ultimo_numero", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("tipo_documento_fin_escritorio_id_unique").on(t.escritorioId, t.id),
    unique("tipo_documento_fin_codigo_unique").on(t.escritorioId, t.codigo),
    referenciaLocal(
      "tipo_documento_fin_tipo_conta_fk",
      t,
      t.tipoContaId,
      tipoConta,
    ),
    referenciaLocal(
      "tipo_documento_fin_padrao_fk",
      t,
      t.padraoId,
      tipoDocFinanceiroPadrao,
    ),
    index("tipo_documento_fin_tipo_idx").on(t.escritorioId, t.tipoContaId),
    index("tipo_documento_fin_padrao_idx").on(t.escritorioId, t.padraoId),
  ],
);

export const beneficiarioCredito = pgTable(
  "beneficiario_credito",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    nome: varchar("nome", { length: 120 }).notNull(),
    regra: text("regra", {
      enum: ["CLIENTE_E_HONORARIOS", "SOMENTE_HONORARIOS", "SOMENTE_CLIENTE"],
    }).notNull(),
    ativo: boolean("ativo").default(true).notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    check(
      "beneficiario_credito_regra_ck",
      sql`${t.regra} in ('CLIENTE_E_HONORARIOS', 'SOMENTE_HONORARIOS', 'SOMENTE_CLIENTE')`,
    ),
  ],
);

export const contaCaixa = pgTable(
  "conta_caixa",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    nome: varchar("nome", { length: 255 }).notNull(),
    tipoContaCaixaId: id("tipo_conta_caixa_id").notNull(),
    dtInicial: date("dt_inicial").notNull(),
    saldoInicial: dinheiro("saldo_inicial").notNull(),
    saldo: dinheiro("saldo").notNull(),
    saldoNaoCompensado: dinheiro("saldo_nao_compensado")
      .notNull()
      .default("0.00"),
    ativo: boolean("ativo").default(true).notNull(),
    corNaoCompensado: varchar("cor_nao_compensado", { length: 7 }).default(
      "#FF0000",
    ),
    corCompensado: varchar("cor_compensado", { length: 7 }).default("#00FF00"),
    bancoId: id("banco_id").references(() => banco.id),
    codigoAgencia: varchar("codigo_agencia", { length: 10 }),
    codigoConta: varchar("codigo_conta", { length: 30 }),
    descricaoAgencia: varchar("descricao_agencia", { length: 255 }),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    referenciaLocal(
      "conta_caixa_tipo_fk",
      t,
      t.tipoContaCaixaId,
      tipoContaCaixa,
    ),
    index("conta_caixa_tipo_idx").on(t.escritorioId, t.tipoContaCaixaId),
    index("conta_caixa_banco_idx").on(t.bancoId),
    index("conta_caixa_lista_idx").on(t.escritorioId, t.ativo, t.nome),
  ],
);

export const conta = pgTable(
  "conta",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    pessoaId: id("pessoa_id").notNull(),
    categoriaContaId: id("categoria_conta_id").notNull(),
    tipoContaId: id("tipo_conta_id").notNull(),
    tipoDocumentoFinanceiroId: id("tipo_documento_financeiro_id").notNull(),
    atendimentoId: id("atendimento_id"),
    contratoId: id("contrato_id"),
    profissionalId: id("profissional_id"),
    processoId: id("processo_id"),
    requisicaoPagamentoId: id("requisicao_pagamento_id"),
    agendamentoId: id("agendamento_id"),
    contaCaixaId: id("conta_caixa_id"),
    contaOrigemId: id("conta_origem_id"),
    dataBaixaOrigem: date("data_baixa_origem"),
    numeroDocumento: varchar("numero_documento", { length: 255 }),
    historica: boolean("historica").default(false).notNull(),
    dataEmissao: date("data_emissao").notNull(),
    totalParcelas: integer("total_parcelas").notNull().default(1),
    quitada: boolean("quitada").notNull().default(false),
    descricao: text("descricao").notNull(),
    totalConta: dinheiro("total_conta").notNull(),
    proximoVencimentoLancamento: date("proximo_vencimento_lancamento"),
    tipoLancamento: text("tipo_lancamento", {
      enum: ["simples", "parcelada", "recorrente"],
    }),
    ...cancelamento(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    referenciaLocal("conta_pessoa_fk", t, t.pessoaId, pessoa),
    referenciaLocal(
      "conta_categoria_fk",
      t,
      t.categoriaContaId,
      categoriaConta,
    ),
    referenciaLocal("conta_tipo_fk", t, t.tipoContaId, tipoConta),
    referenciaLocal(
      "conta_documento_fk",
      t,
      t.tipoDocumentoFinanceiroId,
      tipoDocumentoFinanceiro,
    ),
    referenciaLocal("conta_caixa_prevista_fk", t, t.contaCaixaId, contaCaixa),
    referenciaLocal("conta_profissional_fk", t, t.profissionalId, pessoa),
    referenciaLocal("conta_origem_fk", t, t.contaOrigemId, t),
    referenciaLocal("conta_agendamento_fk", t, t.agendamentoId, agendamento),
    referenciaLocal("conta_atendimento_fk", t, t.atendimentoId, atendimento),
    referenciaLocal("conta_contrato_fk", t, t.contratoId, contrato),
    referenciaLocal("conta_processo_fk", t, t.processoId, processo),
    referenciaLocal(
      "conta_requisicao_fk",
      t,
      t.requisicaoPagamentoId,
      requisicaoPagamento,
    ),
    uniqueIndex("conta_documento_numero_unique")
      .on(t.escritorioId, t.tipoDocumentoFinanceiroId, t.numeroDocumento)
      .where(sql`not ${t.historica}`),
    index("conta_pessoa_idx").on(t.escritorioId, t.pessoaId),
    index("conta_categoria_idx").on(t.escritorioId, t.categoriaContaId),
    index("conta_documento_idx").on(
      t.escritorioId,
      t.tipoDocumentoFinanceiroId,
    ),
    index("conta_caixa_prevista_idx").on(t.escritorioId, t.contaCaixaId),
    index("conta_profissional_idx").on(t.escritorioId, t.profissionalId),
    index("conta_origem_idx").on(t.escritorioId, t.contaOrigemId),
    index("conta_requisicao_idx").on(t.escritorioId, t.requisicaoPagamentoId),
    index("conta_agendamento_idx").on(t.escritorioId, t.agendamentoId),
    index("conta_atendimento_idx").on(t.escritorioId, t.atendimentoId),
    index("conta_contrato_idx").on(t.escritorioId, t.contratoId),
    index("conta_processo_idx").on(t.escritorioId, t.processoId),
    index("conta_vencimento_idx").on(
      t.escritorioId,
      t.tipoContaId,
      t.quitada,
      t.proximoVencimentoLancamento,
    ),
    check(
      "conta_tipo_lancamento_ck",
      sql`${t.tipoLancamento} in ('simples', 'parcelada', 'recorrente')`,
    ),
    check("conta_quantidade_parcelas_ck", sql`${t.totalParcelas} >= 0`),
  ],
);

export const lotePagamento = pgTable(
  "lote_pagamento",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    pessoaId: id("pessoa_id"),
    dataPagamento: date("data_pagamento").notNull(),
    contaCaixaId: id("conta_caixa_id"),
    tipoPagamentoId: id("tipo_pagamento_id"),
    tipoContaId: id("tipo_conta_id"),
    quantidade: integer("quantidade").notNull(),
    total: dinheiro("total").notNull(),
    historico: text("historico"),
    acao: text("acao", { enum: ["quitar", "compensar"] })
      .notNull()
      .default("quitar"),
    compensado: boolean("compensado").notNull().default(false),
    desfeitoEm: timestamp("desfeito_em", { withTimezone: true }),
    desfeitoPor: id("desfeito_por"),
    ...cancelamento(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    referenciaLocal("lote_pagamento_pessoa_fk", t, t.pessoaId, pessoa),
    referenciaLocal("lote_pagamento_caixa_fk", t, t.contaCaixaId, contaCaixa),
    referenciaLocal(
      "lote_pagamento_tipo_pgto_fk",
      t,
      t.tipoPagamentoId,
      tipoPagamento,
    ),
    referenciaLocal(
      "lote_pagamento_tipo_conta_fk",
      t,
      t.tipoContaId,
      tipoConta,
    ),
    index("lote_pagamento_pessoa_idx").on(t.escritorioId, t.pessoaId),
    index("lote_pagamento_caixa_idx").on(t.escritorioId, t.contaCaixaId),
    index("lote_pagamento_tipo_pgto_idx").on(t.escritorioId, t.tipoPagamentoId),
    index("lote_pagamento_tipo_conta_idx").on(t.escritorioId, t.tipoContaId),
    index("lote_pagamento_criador_idx").on(
      t.escritorioId,
      t.criadoPor,
      t.tipoContaId,
      t.criadoEm,
    ),
    check("lote_pagamento_acao_ck", sql`${t.acao} in ('quitar', 'compensar')`),
    check("lote_pagamento_quantidade_ck", sql`${t.quantidade} >= 0`),
  ],
);

export const lancamento = pgTable(
  "lancamento",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    contaId: id("conta_id").notNull(),
    tipoPagamentoId: id("tipo_pagamento_id").notNull(),
    parcela: integer("parcela").notNull().default(1),
    dtVencimento: date("dt_vencimento").notNull(),
    valor: dinheiro("valor").notNull(),
    dtPagamento: date("dt_pagamento"),
    chequeNumero: varchar("cheque_numero", { length: 100 }),
    chequeBancoId: id("cheque_banco_id").references(() => banco.id),
    extratoId: id("extrato_id"),
    contratoParcelaId: id("contrato_parcela_id"),
    saldo: dinheiro("saldo"),
    acrescimo: dinheiro("acrescimo"),
    desconto: dinheiro("desconto"),
    valorTotal: dinheiro("valor_total").notNull(),
    anteriorPublicacao: boolean("anterior_publicacao").notNull().default(false),
    recebidoSemRepasse: dinheiro("recebido_sem_repasse"),
    ...cancelamento(),
    ...colunasAuditoria(),
  },
  (t): PgTableExtraConfigValue[] => [
    unique().on(t.escritorioId, t.id),
    unique("lancamento_conta_parcela_unique").on(
      t.escritorioId,
      t.contaId,
      t.parcela,
    ),
    referenciaLocal("lancamento_conta_fk", t, t.contaId, conta),
    referenciaLocal(
      "lancamento_tipo_pagamento_fk",
      t,
      t.tipoPagamentoId,
      tipoPagamento,
    ),
    referenciaLocal("lancamento_extrato_fk", t, t.extratoId, extrato),
    referenciaLocal(
      "lancamento_contrato_parcela_fk",
      t,
      t.contratoParcelaId,
      contratoPagamentoParcela,
    ),
    index("lancamento_tipo_pgto_idx").on(t.escritorioId, t.tipoPagamentoId),
    index("lancamento_cheque_banco_idx").on(t.chequeBancoId),
    index("lancamento_extrato_idx").on(t.escritorioId, t.extratoId),
    index("lancamento_vencimento_idx").on(t.escritorioId, t.dtVencimento),
    index("lancamento_pagamento_idx").on(t.escritorioId, t.dtPagamento),
    index("lancamento_contrato_parcela_idx").on(
      t.escritorioId,
      t.contratoParcelaId,
    ),
    check("lancamento_parcela_ck", sql`${t.parcela} > 0`),
  ],
);

export const extrato = pgTable(
  "extrato",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    contaCaixaId: id("conta_caixa_id").notNull(),
    lancamentoId: id("lancamento_id"),
    categoriaContaId: id("categoria_conta_id"),
    tipoExtratoId: id("tipo_extrato_id").notNull(),
    transferenciaContaCaixaId: id("transferencia_conta_caixa_id"),
    extratoVinculadoId: id("extrato_vinculado"),
    estornoDeId: id("estorno_de_id"),
    entradaValor: dinheiro("entrada_valor").notNull().default("0.00"),
    saidaValor: dinheiro("saida_valor").notNull().default("0.00"),
    dataLancamento: date("data_lancamento").notNull(),
    dataBaixa: date("data_baixa"),
    descontoBaixa: dinheiro("desconto_baixa").notNull().default("0.00"),
    dataPrevisaoCompensacao: date("data_previsao_compensacao"),
    compensado: boolean("compensado").notNull().default(false),
    dataCompensacao: date("data_compensacao"),
    historico: varchar("historico", { length: 3000 }),
    lotePagamentoId: id("lote_pagamento_id"),
    ...cancelamento(),
    ...colunasAuditoria(),
  },
  (t): PgTableExtraConfigValue[] => [
    unique().on(t.escritorioId, t.id),
    referenciaLocal("extrato_caixa_fk", t, t.contaCaixaId, contaCaixa),
    referenciaLocal("extrato_lancamento_fk", t, t.lancamentoId, lancamento),
    referenciaLocal(
      "extrato_categoria_fk",
      t,
      t.categoriaContaId,
      categoriaConta,
    ),
    referenciaLocal("extrato_tipo_fk", t, t.tipoExtratoId, tipoExtrato),
    referenciaLocal(
      "extrato_transferencia_caixa_fk",
      t,
      t.transferenciaContaCaixaId,
      contaCaixa,
    ),
    referenciaLocal("extrato_vinculado_fk", t, t.extratoVinculadoId, t),
    referenciaLocal("extrato_estorno_fk", t, t.estornoDeId, t),
    referenciaLocal("extrato_lote_fk", t, t.lotePagamentoId, lotePagamento),
    index("extrato_caixa_idx").on(t.escritorioId, t.contaCaixaId),
    index("extrato_caixa_compensacao_idx").on(
      t.contaCaixaId,
      t.dataCompensacao,
    ),
    index("extrato_escritorio_compensacao_idx").on(
      t.escritorioId,
      t.dataCompensacao,
    ),
    index("extrato_escritorio_lancamento_data_idx").on(
      t.escritorioId,
      t.dataLancamento,
    ),
    index("extrato_escritorio_previsao_idx").on(
      t.escritorioId,
      t.dataPrevisaoCompensacao,
    ),
    index("extrato_lancamento_idx").on(t.escritorioId, t.lancamentoId),
    index("extrato_categoria_idx").on(t.escritorioId, t.categoriaContaId),
    index("extrato_tipo_idx").on(t.escritorioId, t.tipoExtratoId),
    index("extrato_transferencia_idx").on(
      t.escritorioId,
      t.transferenciaContaCaixaId,
    ),
    index("extrato_vinculado_idx").on(t.escritorioId, t.extratoVinculadoId),
    uniqueIndex("extrato_estorno_uidx").on(t.escritorioId, t.estornoDeId),
    index("extrato_lote_idx").on(t.escritorioId, t.lotePagamentoId),
    check("extrato_estorno_proprio_ck", sql`${t.estornoDeId} <> ${t.id}`),
    check(
      "extrato_compensacao_ck",
      sql`${t.compensado} = (${t.dataCompensacao} is not null)`,
    ),
  ],
);

export const lotePagamentoItem = pgTable(
  "lote_pagamento_item",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    lotePagamentoId: id("lote_pagamento_id").notNull(),
    lancamentoId: id("lancamento_id").notNull(),
    extratoId: id("extrato_id").notNull(),
    valor: dinheiro("valor").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal(
      "lote_pgto_item_lote_fk",
      t,
      t.lotePagamentoId,
      lotePagamento,
    ),
    referenciaLocal(
      "lote_pgto_item_lancamento_fk",
      t,
      t.lancamentoId,
      lancamento,
    ),
    referenciaLocal("lote_pgto_item_extrato_fk", t, t.extratoId, extrato),
    unique("lote_pgto_item_extrato_unique").on(
      t.escritorioId,
      t.lotePagamentoId,
      t.extratoId,
    ),
    index("lote_pgto_item_lancamento_idx").on(t.escritorioId, t.lancamentoId),
    index("lote_pgto_item_extrato_idx").on(t.escritorioId, t.extratoId),
  ],
);

export const lotePagamentoItemHistorico = pgTable(
  "lote_pagamento_item_historico",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    lotePagamentoId: id("lote_pagamento_id").notNull(),
    lancamentoId: id("lancamento_id").notNull(),
    extratoId: id("extrato_id").notNull(),
    valor: dinheiro("valor").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("lote_item_hist_lote_fk", t, t.lotePagamentoId, lotePagamento),
    index("lote_item_hist_lote_idx").on(t.escritorioId, t.lotePagamentoId),
  ],
);

export const financeiroConfiguracao = pgTable(
  "financeiro_configuracao",
  {
    id: identidade(),
    escritorioId: escritorioLocal().unique(),
    pctNfPadrao: percentual("pct_nf_padrao").notNull().default("16"),
    repasseVencimentoTipo: text("repasse_vencimento_tipo", {
      enum: ["DIAS", "ULTIMO_DIA_MES"],
    })
      .notNull()
      .default("ULTIMO_DIA_MES"),
    repasseDiasVencimento: integer("repasse_dias_vencimento")
      .notNull()
      .default(0),
    repasseCategoriaContaId: id("repasse_categoria_conta_id"),
    repasseTipoDocumentoId: id("repasse_tipo_documento_id"),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal(
      "financeiro_config_categoria_fk",
      t,
      t.repasseCategoriaContaId,
      categoriaConta,
    ),
    referenciaLocal(
      "financeiro_config_doc_fk",
      t,
      t.repasseTipoDocumentoId,
      tipoDocumentoFinanceiro,
    ),
    index("financeiro_config_categoria_idx").on(
      t.escritorioId,
      t.repasseCategoriaContaId,
    ),
    index("financeiro_config_doc_idx").on(
      t.escritorioId,
      t.repasseTipoDocumentoId,
    ),
    check(
      "financeiro_config_pct_nf_ck",
      sql`${t.pctNfPadrao} between 0 and 100`,
    ),
    check(
      "financeiro_config_dias_ck",
      sql`${t.repasseDiasVencimento} between 0 and 999`,
    ),
    check(
      "financeiro_config_vencimento_ck",
      sql`${t.repasseVencimentoTipo} in ('DIAS', 'ULTIMO_DIA_MES')`,
    ),
  ],
);

export const lancamentoProfissional = pgTable(
  "lancamento_profissional",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    lancamentoId: id("lancamento_id").notNull(),
    pessoaId: id("pessoa_id").notNull(),
    percentual: percentual("percentual"),
    valor: dinheiro("valor"),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("lanc_prof_escritorio_id_unique").on(t.escritorioId, t.id),
    referenciaLocal("lanc_prof_lancamento_fk", t, t.lancamentoId, lancamento),
    referenciaLocal("lanc_prof_pessoa_fk", t, t.pessoaId, pessoa),
    index("lanc_prof_lancamento_idx").on(t.escritorioId, t.lancamentoId),
    index("lanc_prof_pessoa_idx").on(t.escritorioId, t.pessoaId),
  ],
);

export const lancamentoProfissionalAjuste = pgTable(
  "lancamento_profissional_ajuste",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    lancamentoProfissionalId: id("lancamento_profissional_id").notNull(),
    extratoId: id("extrato_id"),
    estornadoEm: timestamp("estornado_em", { withTimezone: true }),
    tipo: text("tipo", { enum: ["acrescimo", "desconto"] }).notNull(),
    valor: dinheiro("valor").notNull(),
    descricao: varchar("descricao", { length: 255 }),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal(
      "lanc_prof_ajuste_profissional_fk",
      t,
      t.lancamentoProfissionalId,
      lancamentoProfissional,
    ),
    index("lanc_prof_ajuste_prof_idx").on(
      t.escritorioId,
      t.lancamentoProfissionalId,
    ),
    referenciaLocal("lanc_prof_ajuste_extrato_fk", t, t.extratoId, extrato),
    index("lanc_prof_ajuste_extrato_idx").on(t.escritorioId, t.extratoId),
    check(
      "lanc_prof_ajuste_tipo_ck",
      sql`${t.tipo} in ('acrescimo', 'desconto')`,
    ),
  ],
);
