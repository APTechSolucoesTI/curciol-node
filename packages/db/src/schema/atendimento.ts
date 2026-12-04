import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  foreignKey,
  index,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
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
import { agendamento, agendamentoHistorico, procedimento } from "./agenda.ts";
import { contrato } from "./contratos.ts";
import { modeloDocumento } from "./documentos.ts";
import { pessoa } from "./pessoas.ts";
import { arquivo, escritorio } from "./plataforma.ts";
import { usuario } from "./usuario.ts";

const id = (nome: string) => bigint(nome, { mode: "bigint" });
const instante = (nome: string) => timestamp(nome, { withTimezone: true });
const escritorioLocal = () => escritorioId().references(() => escritorio.id);

export const codigoTipoAtendimento = pgEnum("codigo_tipo_atendimento", [
  "AGENDADO",
  "AVULSO",
]);

export const tipoAtendimento = pgTable("tipo_atendimento", {
  id: identidade(),
  codigo: codigoTipoAtendimento("codigo").notNull().unique(),
  nome: varchar("nome", { length: 255 }).notNull(),
});

export const atendimento = pgTable(
  "atendimento",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    agendamentoId: id("agendamento_id"),
    clienteId: id("cliente_id").notNull(),
    profissionalId: id("profissional_id").notNull(),
    tipoAtendimentoId: id("tipo_atendimento_id")
      .notNull()
      .references(() => tipoAtendimento.id),
    informacoes: varchar("informacoes", { length: 500 }),
    dtInicio: instante("dt_inicio"),
    dtFinal: instante("dt_final"),
    finalizadoEm: instante("finalizado_em"),
    finalizadoPor: id("finalizado_por").references(() => usuario.id),
    reabertoEm: instante("reaberto_em"),
    valorTotal: dinheiro("valor_total").default("0").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    referenciaLocal(
      "atendimento_agendamento_fk",
      t,
      t.agendamentoId,
      agendamento,
    ),
    referenciaLocal("atendimento_cliente_fk", t, t.clienteId, pessoa),
    referenciaLocal("atendimento_profissional_fk", t, t.profissionalId, pessoa),
    uniqueIndex("atendimento_agendamento_uidx").on(
      t.escritorioId,
      t.agendamentoId,
    ),
    index("atendimento_cliente_timeline_idx").on(
      t.escritorioId,
      t.clienteId,
      t.dtInicio,
      t.id,
    ),
    index("atendimento_profissional_idx").on(
      t.escritorioId,
      t.profissionalId,
      t.dtInicio,
    ),
    index("atendimento_tipo_idx").on(t.tipoAtendimentoId, t.escritorioId),
    index("atendimento_periodo_idx").on(t.escritorioId, t.dtInicio, t.dtFinal),
    index("atendimento_finalizado_por_idx").on(t.finalizadoPor),
    check("atendimento_periodo_ck", sql`${t.dtFinal} >= ${t.dtInicio}`),
    check("atendimento_valor_ck", sql`${t.valorTotal} >= 0`),
  ],
);

export const atendimentoFichaHistorica = pgTable(
  "atendimento_ficha_historica",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    clienteId: id("cliente_id").notNull(),
    agendamentoId: id("agendamento_id"),
    agendamentoHistoricoId: id("agendamento_historico_id"),
    atendimentoAtivoId: id("atendimento_ativo_id"),
    original: jsonb("original").notNull(),
    historicos: jsonb("historicos").notNull(),
    procedimentos: jsonb("procedimentos").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("ficha_hist_cliente_fk", t, t.clienteId, pessoa),
    referenciaLocal("ficha_hist_agendamento_fk", t, t.agendamentoId, agendamento),
    referenciaLocal("ficha_hist_reserva_fk", t, t.agendamentoHistoricoId, agendamentoHistorico),
    index("ficha_hist_agendamento_idx").on(t.escritorioId, t.agendamentoId),
    index("ficha_hist_reserva_idx").on(t.escritorioId, t.agendamentoHistoricoId),
    index("ficha_hist_cliente_idx").on(t.escritorioId, t.clienteId),
    check(
      "ficha_hist_origem_ck",
      sql`(${t.agendamentoId} is null) = (${t.atendimentoAtivoId} is null)
        and (${t.agendamentoHistoricoId} is null or ${t.agendamentoId} is null)`,
    ),
  ],
);

export const atendimentoHistorico = pgTable(
  "atendimento_historico",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    atendimentoId: id("atendimento_id").notNull(),
    data: instante("data").defaultNow().notNull(),
    historico: text("historico").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal(
      "atendimento_historico_atendimento_fk",
      t,
      t.atendimentoId,
      atendimento,
    ),
    index("atendimento_historico_timeline_idx").on(
      t.escritorioId,
      t.atendimentoId,
      t.data,
      t.id,
    ),
  ],
);

export const atendimentoProcedimento = pgTable(
  "atendimento_procedimento",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    atendimentoId: id("atendimento_id").notNull(),
    procedimentoId: id("procedimento_id").notNull(),
    quantidade: numeric("quantidade", { precision: 14, scale: 4 }).notNull(),
    valor: dinheiro("valor").notNull(),
    valorTotal: dinheiro("valor_total").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal(
      "atendimento_procedimento_atendimento_fk",
      t,
      t.atendimentoId,
      atendimento,
    ),
    referenciaLocal(
      "atendimento_procedimento_procedimento_fk",
      t,
      t.procedimentoId,
      procedimento,
    ),
    index("atendimento_procedimento_atendimento_idx").on(
      t.escritorioId,
      t.atendimentoId,
    ),
    index("atendimento_procedimento_procedimento_idx").on(
      t.escritorioId,
      t.procedimentoId,
    ),
    check("atendimento_procedimento_quantidade_ck", sql`${t.quantidade} > 0`),
    check(
      "atendimento_procedimento_valores_ck",
      sql`${t.valor} >= 0 and ${t.valorTotal} >= 0`,
    ),
  ],
);

export const atendimentoProcedimentoHistorico = pgTable(
  "atendimento_procedimento_historico",
  {
    id: identidade(),
    escritorioId: escritorioId(),
    atendimentoId: id("atendimento_id").notNull(),
    procedimentoId: id("procedimento_id").notNull(),
    original: jsonb("original").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    foreignKey({
      name: "atd_proc_hist_escritorio_fk",
      columns: [t.escritorioId],
      foreignColumns: [escritorio.id],
    }),
    referenciaLocal("atd_proc_hist_ficha_fk", t, t.atendimentoId, atendimento),
    referenciaLocal("atd_proc_hist_catalogo_fk", t, t.procedimentoId, procedimento),
    index("atd_proc_hist_ficha_idx").on(t.escritorioId, t.atendimentoId),
    index("atd_proc_hist_catalogo_idx").on(t.escritorioId, t.procedimentoId),
  ],
);

export const atendimentoContrato = pgTable(
  "atendimento_contrato",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    atendimentoId: id("atendimento_id").notNull(),
    contratoId: id("contrato_id").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal(
      "atendimento_contrato_atendimento_fk",
      t,
      t.atendimentoId,
      atendimento,
    ),
    referenciaLocal(
      "atendimento_contrato_contrato_fk",
      t,
      t.contratoId,
      contrato,
    ),
    unique("atendimento_contrato_vinculo_uk").on(
      t.escritorioId,
      t.atendimentoId,
      t.contratoId,
    ),
    index("atendimento_contrato_contrato_idx").on(t.escritorioId, t.contratoId),
  ],
);

export const padraoAtendimentoDocumento = pgTable(
  "padrao_atendimento_documento",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    nome: varchar("nome", { length: 255 }).notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    index("padrao_atendimento_documento_nome_idx").on(t.escritorioId, t.nome),
  ],
);

export const padraoAtendModeloDoc = pgTable(
  "padrao_atend_modelo_doc",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    tipoPadraoDocAtendimentoId: id("tipo_padrao_doc_atendimento_id").notNull(),
    modeloDocumentoId: id("modelo_documento_id").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal(
      "padrao_atend_modelo_doc_padrao_fk",
      t,
      t.tipoPadraoDocAtendimentoId,
      padraoAtendimentoDocumento,
    ),
    referenciaLocal(
      "padrao_atend_modelo_doc_modelo_fk",
      t,
      t.modeloDocumentoId,
      modeloDocumento,
    ),
    unique("padrao_atend_modelo_doc_vinculo_uk").on(
      t.escritorioId,
      t.tipoPadraoDocAtendimentoId,
      t.modeloDocumentoId,
    ),
    index("padrao_atend_modelo_doc_modelo_idx").on(
      t.escritorioId,
      t.modeloDocumentoId,
    ),
  ],
);

export const anexo = pgTable(
  "anexo",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    atendimentoId: id("atendimento_id").notNull(),
    arquivoId: uuid("arquivo_id").notNull(),
    observacao: text("observacao"),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("anexo_atendimento_fk", t, t.atendimentoId, atendimento),
    referenciaLocal("anexo_arquivo_fk", t, t.arquivoId, arquivo),
    index("anexo_atendimento_idx").on(t.escritorioId, t.atendimentoId),
    index("anexo_arquivo_idx").on(t.escritorioId, t.arquivoId),
  ],
);
