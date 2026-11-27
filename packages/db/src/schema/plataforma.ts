import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import {
  bytea,
  colunasAuditoria,
  escritorioId,
  exclusaoLogica,
  identidade,
} from "./_comum.ts";
import { cidade } from "./geografia.ts";
import { usuario } from "./usuario.ts";

export const escritorio = pgTable(
  "escritorio",
  {
    id: identidade(),
    codigo: text("codigo").notNull().unique(),
    // PENDENCIA PEND-005: identificador legado opcional para o ETL.
    systemUnitId: bigint("system_unit_id", { mode: "bigint" }).unique(),
    cidadeId: bigint("cidade_id", { mode: "bigint" })
      .notNull()
      .references(() => cidade.id),
    nome: text("nome").notNull(),
    cnpj: text("cnpj").notNull(),
    telefone: text("telefone").notNull(),
    email: text("email").notNull(),
    endereco: text("endereco").notNull(),
    bairro: text("bairro").notNull(),
    cep: text("cep").notNull(),
    numero: text("numero"),
    complemento: text("complemento"),
    logoDocumento: text("logo_documento"),
    urlSistema: text("url_sistema"),
    urlApchat: text("url_apchat"),
    urlTelaApchat: text("url_tela_apchat"),
    webhookApchatIps: text("webhook_apchat_ips"),
    urlApmail: text("url_apmail"),
    apchatAbrirApp: boolean("apchat_abrir_app").default(false).notNull(),
    apmailAbrirApp: boolean("apmail_abrir_app").default(false).notNull(),
    apmailEmailIntegracao: varchar("apmail_email_integracao", { length: 255 }),
    cronAvisoWhatsapp: text("cron_aviso_whatsapp").default("5519988790174"),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    index("escritorio_cidade_idx").on(t.cidadeId),
    index("escritorio_cnpj_idx").on(t.cnpj),
    index("escritorio_ativo_nome_idx").on(t.excluidoEm, t.nome),
  ],
);

export const escritorioIntegracao = pgTable(
  "escritorio_integracao",
  {
    id: identidade(),
    escritorioId: escritorioId().references(() => escritorio.id),
    tipo: text("tipo", { enum: ["apchat", "apmail", "smtp", "publicacoes"] }).notNull(),
    config: jsonb("config")
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    segredoCifrado: bytea("segredo_cifrado").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("escritorio_integracao_tipo_unique").on(t.escritorioId, t.tipo),
    check(
      "escritorio_integracao_tipo_ck",
      sql`${t.tipo} in ('apchat', 'apmail', 'smtp', 'publicacoes')`,
    ),
  ],
);

export const auditoria = pgTable(
  "auditoria",
  {
    id: identidade(),
    escritorioId: escritorioId().references(() => escritorio.id),
    entidade: text("entidade").notNull(),
    entidadeId: text("entidade_id").notNull(),
    acao: text("acao", {
      enum: ["criar", "alterar", "excluir", "estornar", "acao_especial"],
    }).notNull(),
    antes: jsonb("antes"),
    depois: jsonb("depois"),
    usuarioId: bigint("usuario_id", { mode: "bigint" }).references(
      () => usuario.id,
    ),
    requestId: text("request_id").notNull(),
    criadoEm: timestamp("criado_em", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    check(
      "auditoria_acao_ck",
      sql`${t.acao} in ('criar', 'alterar', 'excluir', 'estornar', 'acao_especial')`,
    ),
    index("auditoria_entidade_idx").on(t.entidade, t.entidadeId),
    index("auditoria_criado_em_idx").on(t.criadoEm),
    index("auditoria_escritorio_idx").on(t.escritorioId, t.criadoEm),
    index("auditoria_usuario_idx").on(t.usuarioId),
  ],
);

export const arquivo = pgTable(
  "arquivo",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    escritorioId: escritorioId().references(() => escritorio.id),
    nomeOriginal: text("nome_original").notNull(),
    mime: text("mime").notNull(),
    tamanho: bigint("tamanho", { mode: "number" }).notNull(),
    sha256: text("sha256").notNull(),
    caminho: text("caminho").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    index("arquivo_escritorio_idx").on(t.escritorioId),
    unique("arquivo_escritorio_id_unique").on(t.escritorioId, t.id),
  ],
);

export const notificacao = pgTable(
  "notificacao",
  {
    id: identidade(),
    escritorioId: escritorioId().references(() => escritorio.id),
    usuarioId: bigint("usuario_id", { mode: "bigint" })
      .notNull()
      .references(() => usuario.id),
    titulo: text("titulo").notNull(),
    mensagem: text("mensagem").notNull(),
    icone: text("icone"),
    link: text("link"),
    lidaEm: timestamp("lida_em", { withTimezone: true }),
    ...colunasAuditoria(),
  },
  (t) => [
    index("notificacao_escritorio_usuario_idx").on(
      t.escritorioId,
      t.usuarioId,
      t.lidaEm,
      t.criadoEm,
    ),
    index("notificacao_usuario_idx").on(t.usuarioId),
  ],
);

export const jobExecucao = pgTable(
  "job_execucao",
  {
    id: identidade(),
    job: text("job").notNull(),
    inicio: timestamp("inicio", { withTimezone: true }).defaultNow().notNull(),
    fim: timestamp("fim", { withTimezone: true }),
    status: text("status", { enum: ["ok", "erro"] }),
    mensagem: text("mensagem"),
    escritorioId: bigint("escritorio_id", { mode: "bigint" }).references(
      () => escritorio.id,
    ),
  },
  (t) => [
    check("job_execucao_status_ck", sql`${t.status} in ('ok', 'erro')`),
    index("job_execucao_job_inicio_idx").on(t.job, t.inicio),
    index("job_execucao_escritorio_idx").on(t.escritorioId),
  ],
);

export const mensagemSaida = pgTable(
  "mensagem_saida",
  {
    id: identidade(),
    escritorioId: escritorioId().references(() => escritorio.id),
    canal: text("canal", { enum: ["whatsapp", "email"] }).notNull(),
    destino: text("destino").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    payloadCifrado: boolean("payload_cifrado").default(false).notNull(),
    status: text("status", {
      enum: ["pendente", "enviando", "enviado", "falhou", "bloqueado_ambiente"],
    })
      .default("pendente")
      .notNull(),
    tentativas: integer("tentativas").default(0).notNull(),
    proximaTentativaEm: timestamp("proxima_tentativa_em", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
    erro: text("erro"),
    origemTipo: text("origem_tipo"),
    origemId: bigint("origem_id", { mode: "bigint" }),
    enviadoEm: timestamp("enviado_em", { withTimezone: true }),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("mensagem_saida_local_uk").on(t.escritorioId, t.id),
    check("mensagem_saida_canal_ck", sql`${t.canal} in ('whatsapp', 'email')`),
    check(
      "mensagem_saida_status_ck",
      sql`${t.status} in ('pendente', 'enviando', 'enviado', 'falhou', 'bloqueado_ambiente')`,
    ),
    index("mensagem_saida_escritorio_idx").on(t.escritorioId),
    index("mensagem_saida_status_tentativa_idx").on(
      t.status,
      t.proximaTentativaEm,
    ),
  ],
);

export const preferenciaLista = pgTable(
  "preferencia_lista",
  {
    usuarioId: bigint("usuario_id", { mode: "bigint" })
      .notNull()
      .references(() => usuario.id),
    listKey: text("list_key").notNull(),
    config: jsonb("config").$type<Record<string, unknown>>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.usuarioId, t.listKey] })],
);
