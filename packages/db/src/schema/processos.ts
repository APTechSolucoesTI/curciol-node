import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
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
import { usuario } from "./usuario.ts";

const id = (nome: string) => bigint(nome, { mode: "bigint" });
const escritorioLocal = () => escritorioId().references(() => escritorio.id);
const nome = () => varchar("nome", { length: 255 }).notNull();
const cadastroJuizo = () => ({
  id: identidade(),
  nome: nome(),
  excluidoEm: exclusaoLogica(),
  ...colunasAuditoria(),
});

export const tribunal = pgTable("tribunal", cadastroJuizo());
export const foro = pgTable("foro", cadastroJuizo());
export const comarca = pgTable("comarca", cadastroJuizo());
export const vara = pgTable("vara", cadastroJuizo());
export const orgao = pgTable("orgao", cadastroJuizo());

export const codigoTipoProcesso = pgEnum("codigo_tipo_processo", [
  "JUDICIAL",
  "EXTRAJUDICIAL",
]);

export const tipoProcesso = pgTable(
  "tipo_processo",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    codigo: codigoTipoProcesso("codigo").notNull(),
    nome: nome(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique().on(t.escritorioId, t.codigo),
  ],
);

export const area = pgTable(
  "area",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    nome: nome(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [unique().on(t.escritorioId, t.id)],
);

export const assunto = pgTable(
  "assunto",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    areaId: id("area_id").notNull(),
    nome: nome(),
    descricao: text("descricao"),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    referenciaLocal("assunto_area_fk", t, t.areaId, area),
    index("assunto_area_idx").on(t.escritorioId, t.areaId),
  ],
);

export const envolvimento = pgTable(
  "envolvimento",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    tipoProcessoId: id("tipo_processo_id").notNull(),
    nome: nome(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    referenciaLocal(
      "envolvimento_tipo_processo_fk",
      t,
      t.tipoProcessoId,
      tipoProcesso,
    ),
    index("envolvimento_tipo_processo_idx").on(
      t.escritorioId,
      t.tipoProcessoId,
    ),
  ],
);

export const statusProcessual = pgTable(
  "status_processual",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    tipoProcessoId: id("tipo_processo_id").notNull(),
    nome: nome(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    referenciaLocal(
      "status_processual_tipo_processo_fk",
      t,
      t.tipoProcessoId,
      tipoProcesso,
    ),
    index("status_processual_tipo_processo_idx").on(
      t.escritorioId,
      t.tipoProcessoId,
    ),
  ],
);

export const processo = pgTable(
  "processo",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    tipoProcessoId: id("tipo_processo_id").notNull(),
    numeroCnjNumero: text("numero_cnj_numero"),
    numeroOutro: text("numero_outro"),
    tribunalId: id("tribunal_id").references(() => tribunal.id),
    foroId: id("foro_id").references(() => foro.id),
    comarcaId: id("comarca_id").references(() => comarca.id),
    varaId: id("vara_id").references(() => vara.id),
    orgaoId: id("orgao_id").references(() => orgao.id),
    dataDistribuicaoProtocolo: date("data_distribuicao_protocolo"),
    valorCausa: dinheiro("valor_causa"),
    areaId: id("area_id"),
    assuntoId: id("assunto_id"),
    gratuidadeProcessual: boolean("gratuidade_processual")
      .notNull()
      .default(false),
    statusProcessualId: id("status_processual_id"),
    responsavelId: id("responsavel_id"),
    envolvimentoId: id("envolvimento_id"),
    observacao: text("observacao"),
    exibirCliente: boolean("exibir_cliente").notNull().default(false),
    preProcesso: boolean("pre_processo").notNull().default(false),
    descricaoPreProcesso: text("descricao_pre_processo"),
    dataConversao: timestamp("data_conversao", { withTimezone: true }),
    conversaoUserId: id("conversao_user_id").references(() => usuario.id),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    referenciaLocal("processo_tipo_fk", t, t.tipoProcessoId, tipoProcesso),
    referenciaLocal("processo_area_fk", t, t.areaId, area),
    referenciaLocal("processo_assunto_fk", t, t.assuntoId, assunto),
    referenciaLocal(
      "processo_status_fk",
      t,
      t.statusProcessualId,
      statusProcessual,
    ),
    referenciaLocal("processo_responsavel_fk", t, t.responsavelId, pessoa),
    referenciaLocal(
      "processo_envolvimento_fk",
      t,
      t.envolvimentoId,
      envolvimento,
    ),
    index("processo_tipo_idx").on(t.escritorioId, t.tipoProcessoId),
    index("processo_area_idx").on(t.escritorioId, t.areaId),
    index("processo_assunto_idx").on(t.escritorioId, t.assuntoId),
    index("processo_status_idx").on(t.escritorioId, t.statusProcessualId),
    index("processo_responsavel_idx").on(t.escritorioId, t.responsavelId),
    index("processo_envolvimento_idx").on(t.escritorioId, t.envolvimentoId),
    index("processo_tribunal_idx").on(t.tribunalId),
    index("processo_foro_idx").on(t.foroId),
    index("processo_comarca_idx").on(t.comarcaId),
    index("processo_vara_idx").on(t.varaId),
    index("processo_orgao_idx").on(t.orgaoId),
    index("processo_conversao_usuario_idx").on(t.conversaoUserId),
    uniqueIndex("processo_numero_uidx")
      .on(t.escritorioId, t.numeroCnjNumero)
      .where(
        sql`${t.numeroCnjNumero} is not null and btrim(${t.numeroCnjNumero}) <> ''`,
      ),
    index("processo_pre_processo_idx")
      .on(t.escritorioId, t.criadoEm.desc(), t.id.desc())
      .where(sql`${t.preProcesso}`),
    check(
      "processo_pre_processo_ck",
      sql`not ${t.preProcesso} or (
        ${t.numeroCnjNumero} is null and ${t.dataConversao} is null and
        nullif(btrim(${t.descricaoPreProcesso}), '') is not null
      )`,
    ),
  ],
);

export const processoVinculo = pgTable(
  "processo_vinculo",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    processoPrincipalId: id("processo_principal_id").notNull(),
    processoIncidenteId: id("processo_incidente_id").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("vinculo_principal_fk", t, t.processoPrincipalId, processo),
    referenciaLocal("vinculo_incidente_fk", t, t.processoIncidenteId, processo),
    index("vinculo_principal_idx").on(t.escritorioId, t.processoPrincipalId),
    unique("vinculo_um_principal_unique").on(
      t.escritorioId,
      t.processoIncidenteId,
    ),
    check(
      "vinculo_autorreferencia_ck",
      sql`${t.processoPrincipalId} <> ${t.processoIncidenteId}`,
    ),
  ],
);

export const processoVinculoHistorico = pgTable(
  "processo_vinculo_historico",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    processoPrincipalId: id("processo_principal_id").notNull(),
    processoIncidenteId: id("processo_incidente_id").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("vinculo_historico_principal_fk", t, t.processoPrincipalId, processo),
    referenciaLocal("vinculo_historico_incidente_fk", t, t.processoIncidenteId, processo),
    index("vinculo_historico_principal_idx").on(t.escritorioId, t.processoPrincipalId),
    index("vinculo_historico_incidente_idx").on(t.escritorioId, t.processoIncidenteId),
    check(
      "vinculo_historico_autorreferencia_ck",
      sql`${t.processoPrincipalId} <> ${t.processoIncidenteId}`,
    ),
  ],
);
