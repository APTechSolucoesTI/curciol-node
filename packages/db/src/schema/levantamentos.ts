import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  index,
  integer,
  pgTable,
  unique,
  varchar,
} from "drizzle-orm/pg-core";
import {
  colunasAuditoria,
  dinheiro,
  escritorioId,
  identidade,
  percentual,
  referenciaLocal,
} from "./_comum.ts";
import { contrato } from "./contratos.ts";
import {
  beneficiarioCredito,
  categoriaConta,
  conta,
  contaCaixa,
  lancamento,
  tipoDocumentoFinanceiro,
  tipoPagamento,
} from "./financeiro.ts";
import { parceriaLevantamento } from "./parceria-levantamento.ts";
import { pessoa } from "./pessoas.ts";
import { escritorio } from "./plataforma.ts";
import { processo } from "./processos.ts";
import {
  requisicaoPagamento,
  requisicaoPagamentoCliente,
  requisicaoPagamentoEtapa3,
} from "./requisicoes-pagamento.ts";

const id = (nome: string) => bigint(nome, { mode: "bigint" });
const escritorioLocal = () => escritorioId().references(() => escritorio.id);

export const levantamentoFinanceiro = pgTable(
  "levantamento_financeiro",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    requisicaoPagamentoEtapa3Id: id("requisicao_pagamento_etapa3_id").notNull(),
    requisicaoPagamentoId: id("requisicao_pagamento_id").notNull(),
    requisicaoPagamentoClienteId: id(
      "requisicao_pagamento_cliente_id",
    ).notNull(),
    contratoId: id("contrato_id"),
    processoId: id("processo_id"),
    beneficiarioCreditoId: id("beneficiario_credito_id").notNull(),
    parceriaLevantamentoId: id("parceria_levantamento_id"),
    regra: varchar("regra", {
      length: 30,
      enum: ["CLIENTE_E_HONORARIOS", "SOMENTE_HONORARIOS", "SOMENTE_CLIENTE"],
    }).notNull(),
    brutoDepositado: dinheiro("bruto_depositado").notNull(),
    valorMle: dinheiro("valor_mle").notNull(),
    descontos: dinheiro("descontos").notNull(),
    descontoPrevidenciario: dinheiro("desconto_previdenciario"),
    descontoAssistencial: dinheiro("desconto_assistencial"),
    descontoIrrf: dinheiro("desconto_irrf"),
    pctHonorarios: percentual("pct_honorarios"),
    pctNf: percentual("pct_nf").notNull(),
    dataLevantamento: date("data_levantamento").notNull(),
    valorLevantado: dinheiro("valor_levantado").notNull(),
    dataDistribuicao: date("data_distribuicao"),
    fracaoA: percentual("fracao_a"),
    fracaoP: percentual("fracao_p"),
    fatorD: percentual("fator_d"),
    u: dinheiro("u"),
    v: dinheiro("v"),
    w: dinheiro("w"),
    z: dinheiro("z").notNull(),
    aa: dinheiro("aa").notNull(),
    ac: dinheiro("ac").notNull(),
    ad: dinheiro("ad").notNull(),
    contaReceberId: id("conta_receber_id"),
    contaPagarId: id("conta_pagar_id"),
    extratoId: id("extrato_id"),
    contaCaixaId: id("conta_caixa_id"),
    clienteVencimento: date("cliente_vencimento"),
    clienteCategoriaContaId: id("cliente_categoria_conta_id"),
    clienteTipoDocumentoId: id("cliente_tipo_documento_id"),
    clienteTipoPagamentoId: id("cliente_tipo_pagamento_id"),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique("levantamento_pagamento_uq").on(
      t.escritorioId,
      t.requisicaoPagamentoEtapa3Id,
    ),
    referenciaLocal(
      "levantamento_pagamento_fk",
      t,
      t.requisicaoPagamentoEtapa3Id,
      requisicaoPagamentoEtapa3,
    ),
    referenciaLocal(
      "levantamento_requisicao_fk",
      t,
      t.requisicaoPagamentoId,
      requisicaoPagamento,
    ),
    referenciaLocal(
      "levantamento_cliente_fk",
      t,
      t.requisicaoPagamentoClienteId,
      requisicaoPagamentoCliente,
    ),
    referenciaLocal("levantamento_contrato_fk", t, t.contratoId, contrato),
    referenciaLocal("levantamento_processo_fk", t, t.processoId, processo),
    referenciaLocal(
      "levantamento_beneficiario_fk",
      t,
      t.beneficiarioCreditoId,
      beneficiarioCredito,
    ),
    referenciaLocal(
      "levantamento_parceria_fk",
      t,
      t.parceriaLevantamentoId,
      parceriaLevantamento,
    ),
    referenciaLocal("levantamento_receber_fk", t, t.contaReceberId, conta),
    referenciaLocal("levantamento_pagar_fk", t, t.contaPagarId, conta),
    referenciaLocal("levantamento_caixa_fk", t, t.contaCaixaId, contaCaixa),
    referenciaLocal(
      "levantamento_cliente_categoria_fk",
      t,
      t.clienteCategoriaContaId,
      categoriaConta,
    ),
    referenciaLocal(
      "levantamento_cliente_documento_fk",
      t,
      t.clienteTipoDocumentoId,
      tipoDocumentoFinanceiro,
    ),
    referenciaLocal(
      "levantamento_cliente_tipo_pagamento_fk",
      t,
      t.clienteTipoPagamentoId,
      tipoPagamento,
    ),
    index("levantamento_requisicao_idx").on(
      t.escritorioId,
      t.requisicaoPagamentoId,
    ),
    index("levantamento_cliente_idx").on(
      t.escritorioId,
      t.requisicaoPagamentoClienteId,
    ),
    index("levantamento_contrato_idx").on(t.escritorioId, t.contratoId),
    index("levantamento_processo_idx").on(t.escritorioId, t.processoId),
    index("levantamento_beneficiario_idx").on(
      t.escritorioId,
      t.beneficiarioCreditoId,
    ),
    index("levantamento_parceria_idx").on(
      t.escritorioId,
      t.parceriaLevantamentoId,
    ),
    index("levantamento_receber_idx").on(t.escritorioId, t.contaReceberId),
    index("levantamento_pagar_idx").on(t.escritorioId, t.contaPagarId),
    index("levantamento_caixa_idx").on(t.escritorioId, t.contaCaixaId),
    index("levantamento_cliente_categoria_idx").on(
      t.escritorioId,
      t.clienteCategoriaContaId,
    ),
    index("levantamento_cliente_documento_idx").on(
      t.escritorioId,
      t.clienteTipoDocumentoId,
    ),
    index("levantamento_cliente_tipo_pagamento_idx").on(
      t.escritorioId,
      t.clienteTipoPagamentoId,
    ),
    check(
      "levantamento_regra_ck",
      sql`${t.regra} in ('CLIENTE_E_HONORARIOS', 'SOMENTE_HONORARIOS', 'SOMENTE_CLIENTE')`,
    ),
  ],
);

export const levantamentoFinanceiroRepasse = pgTable(
  "levantamento_financeiro_repasse",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    levantamentoFinanceiroId: id("levantamento_financeiro_id").notNull(),
    pessoaId: id("pessoa_id").notNull(),
    percentual: percentual("percentual").notNull(),
    valor: dinheiro("valor").notNull(),
    ajusteCentavos: dinheiro("ajuste_centavos").default("0").notNull(),
    ordem: integer("ordem"),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal(
      "levantamento_repasse_ficha_fk",
      t,
      t.levantamentoFinanceiroId,
      levantamentoFinanceiro,
    ).onDelete("cascade"),
    referenciaLocal("levantamento_repasse_pessoa_fk", t, t.pessoaId, pessoa),
    index("levantamento_repasse_ficha_idx").on(
      t.escritorioId,
      t.levantamentoFinanceiroId,
    ),
    index("levantamento_repasse_pessoa_idx").on(t.escritorioId, t.pessoaId),
  ],
);

function camposRecebimento() {
  return {
    contaPagarId: id("conta_pagar_id").notNull(),
    lancamentoPagarId: id("lancamento_pagar_id"),
    contaReceberId: id("conta_receber_id").notNull(),
    lancamentoReceberId: id("lancamento_receber_id").notNull(),
    extratoRecebimentoId: id("extrato_recebimento_id"),
    valor: dinheiro("valor").notNull(),
    valorRecebido: dinheiro("valor_recebido").notNull(),
    dataRecebimento: date("data_recebimento").notNull(),
  };
}

export const levantamentoContaCliente = pgTable(
  "levantamento_conta_cliente",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    levantamentoFinanceiroId: id("levantamento_financeiro_id").notNull(),
    ...camposRecebimento(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("levantamento_conta_cliente_pagar_uq").on(
      t.escritorioId,
      t.contaPagarId,
    ),
    referenciaLocal(
      "levantamento_conta_cliente_ficha_fk",
      t,
      t.levantamentoFinanceiroId,
      levantamentoFinanceiro,
    ).onDelete("cascade"),
    referenciaLocal(
      "levantamento_conta_cliente_pagar_fk",
      t,
      t.contaPagarId,
      conta,
    ).onDelete("cascade"),
    referenciaLocal(
      "levantamento_conta_cliente_receber_fk",
      t,
      t.contaReceberId,
      conta,
    ).onDelete("cascade"),
    referenciaLocal(
      "levantamento_conta_cliente_parcela_pagar_fk",
      t,
      t.lancamentoPagarId,
      lancamento,
    ).onDelete("set null"),
    referenciaLocal(
      "levantamento_conta_cliente_parcela_receber_fk",
      t,
      t.lancamentoReceberId,
      lancamento,
    ),
    index("levantamento_conta_cliente_ficha_idx").on(
      t.escritorioId,
      t.levantamentoFinanceiroId,
    ),
    index("levantamento_conta_cliente_receber_idx").on(
      t.escritorioId,
      t.contaReceberId,
    ),
    index("levantamento_conta_cliente_parcela_pagar_idx").on(
      t.escritorioId,
      t.lancamentoPagarId,
    ),
    index("levantamento_conta_cliente_parcela_receber_idx").on(
      t.escritorioId,
      t.lancamentoReceberId,
    ),
    index("levantamento_conta_cliente_extrato_idx").on(
      t.escritorioId,
      t.extratoRecebimentoId,
    ),
  ],
);

export const repasseColaborador = pgTable(
  "repasse_colaborador",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    pessoaId: id("pessoa_id").notNull(),
    levantamentoFinanceiroId: id("levantamento_financeiro_id"),
    percentual: percentual("percentual").notNull(),
    ...camposRecebimento(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("repasse_colaborador_conta_pagar_uq").on(
      t.escritorioId,
      t.contaPagarId,
    ),
    referenciaLocal(
      "repasse_colaborador_ficha_fk",
      t,
      t.levantamentoFinanceiroId,
      levantamentoFinanceiro,
    ),
    referenciaLocal("repasse_colaborador_pessoa_fk", t, t.pessoaId, pessoa),
    referenciaLocal("repasse_colaborador_pagar_fk", t, t.contaPagarId, conta),
    referenciaLocal(
      "repasse_colaborador_receber_fk",
      t,
      t.contaReceberId,
      conta,
    ),
    referenciaLocal(
      "repasse_colaborador_parcela_pagar_fk",
      t,
      t.lancamentoPagarId,
      lancamento,
    ),
    referenciaLocal(
      "repasse_colaborador_parcela_receber_fk",
      t,
      t.lancamentoReceberId,
      lancamento,
    ),
    index("repasse_colaborador_ficha_idx").on(
      t.escritorioId,
      t.levantamentoFinanceiroId,
    ),
    index("repasse_colaborador_pessoa_idx").on(t.escritorioId, t.pessoaId),
    index("repasse_colaborador_receber_idx").on(
      t.escritorioId,
      t.contaReceberId,
    ),
    index("repasse_colaborador_parcela_pagar_idx").on(
      t.escritorioId,
      t.lancamentoPagarId,
    ),
    index("repasse_colaborador_parcela_receber_idx").on(
      t.escritorioId,
      t.lancamentoReceberId,
    ),
    index("repasse_colaborador_extrato_idx").on(
      t.escritorioId,
      t.extratoRecebimentoId,
    ),
    check("repasse_colaborador_valor_positivo_ck", sql`${t.valor} > 0`),
  ],
);
