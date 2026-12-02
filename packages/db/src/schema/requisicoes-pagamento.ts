import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import {
  colunasAuditoria,
  dinheiro,
  escritorioId,
  exclusaoLogica,
  identidade,
  referenciaLocal,
} from "./_comum.ts";
import { pessoa } from "./pessoas.ts";
import { escritorio } from "./plataforma.ts";
import { processo } from "./processos.ts";

const id = (nome: string) => bigint(nome, { mode: "bigint" });
const escritorioLocal = () => escritorioId().references(() => escritorio.id);

export const codigoTipoRequisicaoPagamento = pgEnum(
  "codigo_tipo_requisicao_pagamento",
  ["RPV", "PRECATORIO", "MLE"],
);

export const codigoStatusRequisicaoPagamento = pgEnum(
  "codigo_status_requisicao_pagamento",
  ["CADASTRADO", "RASCUNHO", "DEPOSITADO", "QUITADO"],
);

export const tiposRequisicaoPagamento = pgTable(
  "tipos_requisicao_pagamento",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    codigo: codigoTipoRequisicaoPagamento("codigo"),
    nome: varchar("nome", { length: 255 }).notNull(),
    descricao: text("descricao"),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique().on(t.escritorioId, t.codigo),
  ],
);

export const statusRequisicaoPagamento = pgTable(
  "status_requisicao_pagamento",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    codigo: codigoStatusRequisicaoPagamento("codigo"),
    nome: varchar("nome", { length: 255 }).notNull(),
    cor: text("cor"),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique().on(t.escritorioId, t.codigo),
  ],
);

export const requisicaoPagamento = pgTable(
  "requisicao_pagamento",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    processoId: id("processo_id").notNull(),
    tiposRequisicaoPagamentoId: id("tipos_requisicao_pagamento_id").notNull(),
    historica: boolean("historica").default(false).notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    uniqueIndex("requisicao_processo_tipo_unique")
      .on(t.escritorioId, t.processoId, t.tiposRequisicaoPagamentoId)
      .where(sql`not ${t.historica}`),
    index("requisicao_processo_idx").on(t.escritorioId, t.processoId),
    referenciaLocal("requisicao_processo_fk", t, t.processoId, processo),
    referenciaLocal(
      "requisicao_tipo_fk",
      t,
      t.tiposRequisicaoPagamentoId,
      tiposRequisicaoPagamento,
    ),
    index("requisicao_tipo_idx").on(
      t.escritorioId,
      t.tiposRequisicaoPagamentoId,
    ),
  ],
);

export const requisicaoPagamentoCliente = pgTable(
  "requisicao_pagamento_cliente",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    pessoaId: id("pessoa_id").notNull(),
    entidadeDevedoraId: id("entidade_devedora_id").notNull(),
    requisicaoPagamentoId: id("requisicao_pagamento_id").notNull(),
    statusRequisicaoPagamentoId: id("status_requisicao_pagamento_id").notNull(),
    valor: dinheiro("valor"),
    obs: text("obs"),
    contaIndicadaMle: varchar("conta_indicada_mle", { length: 255 }),
    dataBase: date("data_base"),
    dataRequerimento: timestamp("data_requerimento", { withTimezone: true }),
    statusAntesQuitadoId: id("status_antes_quitado_id"),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique("requisicao_cliente_pessoa_unique").on(
      t.escritorioId,
      t.requisicaoPagamentoId,
      t.pessoaId,
    ),
    referenciaLocal("requisicao_cliente_pessoa_fk", t, t.pessoaId, pessoa),
    referenciaLocal(
      "requisicao_cliente_devedora_fk",
      t,
      t.entidadeDevedoraId,
      pessoa,
    ),
    referenciaLocal(
      "requisicao_cliente_requisicao_fk",
      t,
      t.requisicaoPagamentoId,
      requisicaoPagamento,
    ),
    referenciaLocal(
      "requisicao_cliente_status_fk",
      t,
      t.statusRequisicaoPagamentoId,
      statusRequisicaoPagamento,
    ),
    referenciaLocal(
      "requisicao_cliente_status_anterior_fk",
      t,
      t.statusAntesQuitadoId,
      statusRequisicaoPagamento,
    ),
    index("requisicao_cliente_pessoa_idx").on(t.escritorioId, t.pessoaId),
    index("requisicao_cliente_devedora_idx").on(
      t.escritorioId,
      t.entidadeDevedoraId,
    ),
    index("requisicao_cliente_status_idx").on(
      t.escritorioId,
      t.statusRequisicaoPagamentoId,
    ),
    index("requisicao_cliente_status_anterior_idx").on(
      t.escritorioId,
      t.statusAntesQuitadoId,
    ),
  ],
);

export const requisicaoPagamentoEtapa2 = pgTable(
  "requisicao_pagamento_etapa2",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    requisicaoPagamentoClienteId: id(
      "requisicao_pagamento_cliente_id",
    ).notNull(),
    processoFilhoId: id("processo_filho_id").notNull(),
    dataDeferimentoExpedicaoRequisitorio: date(
      "data_deferimento_expedicao_requisitorio",
    ),
    protocoloDepreNumero: text("protocolo_depre_numero"),
    protocoloDepreData: date("protocolo_depre_data"),
    numeroOrdem: varchar("numero_ordem", { length: 100 }),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("requisicao_etapa2_cliente_unique").on(
      t.escritorioId,
      t.requisicaoPagamentoClienteId,
    ),
    referenciaLocal(
      "requisicao_etapa2_cliente_fk",
      t,
      t.requisicaoPagamentoClienteId,
      requisicaoPagamentoCliente,
    ),
    referenciaLocal(
      "requisicao_etapa2_processo_fk",
      t,
      t.processoFilhoId,
      processo,
    ),
    index("requisicao_etapa2_processo_idx").on(
      t.escritorioId,
      t.processoFilhoId,
    ),
  ],
);

export const requisicaoPagamentoEtapa3 = pgTable(
  "requisicao_pagamento_etapa3",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    requisicaoPagamentoClienteId: id(
      "requisicao_pagamento_cliente_id",
    ).notNull(),
    processoFilhoId: id("processo_filho_id").notNull(),
    numeroCiclo: integer("numero_ciclo"),
    dataDeposito: date("data_deposito"),
    valorBrutoDepositado: dinheiro("valor_bruto_depositado"),
    valorMle: dinheiro("valor_mle"),
    descontoPrevidenciario: dinheiro("desconto_previdenciario"),
    descontoAssistencial: dinheiro("desconto_assistencial"),
    descontoIrrf: dinheiro("desconto_irrf"),
    contaIndicadaMle: varchar("conta_indicada_mle", { length: 255 }),
    dataPedidoMle: date("data_pedido_mle"),
    dataDeferimentoMle: date("data_deferimento_mle"),
    saldoBruto: dinheiro("saldo_bruto"),
    dataBaseSaldo: date("data_base_saldo"),
    possuiSaldo: boolean("possui_saldo").notNull().default(false),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique("requisicao_etapa3_cliente_ciclo_unique").on(
      t.escritorioId,
      t.requisicaoPagamentoClienteId,
      t.numeroCiclo,
    ),
    referenciaLocal(
      "requisicao_etapa3_cliente_fk",
      t,
      t.requisicaoPagamentoClienteId,
      requisicaoPagamentoCliente,
    ),
    referenciaLocal(
      "requisicao_etapa3_processo_fk",
      t,
      t.processoFilhoId,
      processo,
    ),
    index("requisicao_etapa3_processo_idx").on(
      t.escritorioId,
      t.processoFilhoId,
    ),
  ],
);
