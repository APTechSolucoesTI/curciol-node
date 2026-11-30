import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  inet,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { escritorioId, identidade } from "./_comum.ts";
import { pessoa } from "./pessoas.ts";
import { escritorio } from "./plataforma.ts";
import { usuario } from "./usuario.ts";

export { usuario } from "./usuario.ts";

const usuarioRef = () =>
  bigint("usuario_id", { mode: "bigint" }).references(() => usuario.id);
const grupoRef = () =>
  bigint("grupo_id", { mode: "bigint" })
    .notNull()
    .references(() => grupo.id);
const programaRef = () =>
  bigint("programa_id", { mode: "bigint" })
    .notNull()
    .references(() => programa.id);
const acoes = () =>
  text("acoes")
    .array()
    .default(sql`ARRAY[]::text[]`)
    .notNull();

export const usuarioEscritorio = pgTable(
  "usuario_escritorio",
  {
    usuarioId: usuarioRef().notNull(),
    escritorioId: escritorioId().references(() => escritorio.id),
    padrao: boolean("padrao").default(false).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.usuarioId, t.escritorioId] }),
    index("usuario_escritorio_escritorio_idx").on(t.escritorioId),
    uniqueIndex("usuario_escritorio_padrao_uidx")
      .on(t.usuarioId)
      .where(sql`${t.padrao}`),
  ],
);

export const grupo = pgTable("grupo", {
  id: identidade(),
  nome: text("nome").notNull(),
  codigo: text("codigo").unique(),
  descricao: text("descricao"),
});

export const programa = pgTable("programa", {
  id: identidade(),
  codigo: text("codigo").notNull().unique(),
  nome: text("nome").notNull(),
  modulo: text("modulo").notNull(),
  acoes: acoes(),
});

export const grupoPrograma = pgTable(
  "grupo_programa",
  {
    grupoId: grupoRef(),
    programaId: programaRef(),
    acoes: acoes(),
  },
  (t) => [
    primaryKey({ columns: [t.grupoId, t.programaId] }),
    index("grupo_programa_programa_idx").on(t.programaId),
  ],
);

export const usuarioGrupo = pgTable(
  "usuario_grupo",
  {
    usuarioId: usuarioRef().notNull(),
    grupoId: grupoRef(),
  },
  (t) => [
    primaryKey({ columns: [t.usuarioId, t.grupoId] }),
    index("usuario_grupo_grupo_idx").on(t.grupoId),
  ],
);

export const usuarioPrograma = pgTable(
  "usuario_programa",
  {
    usuarioId: usuarioRef().notNull(),
    programaId: programaRef(),
    acoes: acoes(),
  },
  (t) => [
    primaryKey({ columns: [t.usuarioId, t.programaId] }),
    index("usuario_programa_programa_idx").on(t.programaId),
  ],
);

export const sessao = pgTable(
  "sessao",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    usuarioId: usuarioRef(),
    pessoaId: bigint("pessoa_id", { mode: "bigint" }),
    portalRepresentanteId: bigint("portal_representante_id", { mode: "bigint" }),
    escritorioId: bigint("escritorio_id", { mode: "bigint" }).references(
      () => escritorio.id,
    ),
    tipo: text("tipo", { enum: ["equipe", "portal"] }).notNull(),
    criadoEm: timestamp("criado_em", { withTimezone: true })
      .defaultNow()
      .notNull(),
    ultimoUsoEm: timestamp("ultimo_uso_em", { withTimezone: true })
      .defaultNow()
      .notNull(),
    expiraEm: timestamp("expira_em", { withTimezone: true }).notNull(),
    ip: inet("ip").notNull(),
    userAgent: text("user_agent").notNull(),
    revogadaEm: timestamp("revogada_em", { withTimezone: true }),
    logAcessoId: bigint("log_acesso_id", { mode: "bigint" }).references(
      () => logAcesso.id,
    ),
  },
  (t) => [
    index("sessao_usuario_idx").on(t.usuarioId),
    index("sessao_escritorio_idx").on(t.escritorioId),
    index("sessao_log_acesso_idx").on(t.logAcessoId),
    index("sessao_pessoa_idx").on(t.escritorioId, t.pessoaId),
    index("sessao_portal_representante_idx").on(t.escritorioId, t.portalRepresentanteId),
    foreignKey({
      name: "sessao_pessoa_escritorio_fk",
      columns: [t.escritorioId, t.pessoaId],
      foreignColumns: [pessoa.escritorioId, pessoa.id],
    }),
    foreignKey({
      name: "sessao_portal_representante_fk",
      columns: [t.escritorioId, t.portalRepresentanteId],
      foreignColumns: [pessoa.escritorioId, pessoa.id],
    }),
    check("sessao_portal_representante_ck", sql`
      ${t.portalRepresentanteId} is null or
      (${t.tipo} = 'portal' and ${t.portalRepresentanteId} <> ${t.pessoaId})
    `),
    check("sessao_hash_ck", sql`${t.id} ~ '^[0-9a-f]{64}$'`),
    check(
      "sessao_titular_ck",
      sql`
    (${t.tipo} = 'equipe' and ${t.usuarioId} is not null and ${t.pessoaId} is null)
    or (${t.tipo} = 'portal' and ${t.usuarioId} is null and ${t.pessoaId} is not null and ${t.escritorioId} is not null)
  `,
    ),
  ],
);

export const loginTentativa = pgTable(
  "login_tentativa",
  {
    id: identidade(),
    identificador: text("identificador").notNull(),
    ip: inet("ip").notNull(),
    sucesso: boolean("sucesso").notNull(),
    criadoEm: timestamp("criado_em", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("login_tentativa_identificador_idx").on(t.identificador, t.criadoEm),
    index("login_tentativa_ip_idx").on(t.ip, t.criadoEm),
  ],
);

export const limiteLinkAgendamento = pgTable("limite_link_agendamento", {
  chave: varchar("chave", { length: 64 }).primaryKey(),
  janela: timestamp("janela", { withTimezone: true }).notNull(),
  tentativas: integer("tentativas").notNull(),
}, (t) => [index("limite_link_agendamento_janela_idx").on(t.janela)]);

export const limiteApchatWebhook = pgTable("limite_apchat_webhook", {
  chave: varchar("chave", { length: 64 }).primaryKey(),
  janela: timestamp("janela", { withTimezone: true }).notNull(),
  tentativas: integer("tentativas").notNull(),
}, (t) => [index("limite_apchat_webhook_janela_idx").on(t.janela)]);

export const tokenUsoUnico = pgTable(
  "token_uso_unico",
  {
    hash: varchar("hash", { length: 64 }).primaryKey(),
    finalidade: text("finalidade", {
      enum: [
        "redefinir_senha",
        "primeiro_acesso",
        "redefinir_senha_portal",
        "representar_cliente_portal",
        "link_agendamento",
        "configurar_totp",
        "confirmar_ajuste_financeiro",
      ],
    }).notNull(),
    usuarioId: usuarioRef(),
    pessoaId: bigint("pessoa_id", { mode: "bigint" }).references(
      () => pessoa.id,
    ),
    dados: jsonb("dados")
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    expiraEm: timestamp("expira_em", { withTimezone: true }).notNull(),
    usadoEm: timestamp("usado_em", { withTimezone: true }),
  },
  (t) => [
    index("token_uso_unico_usuario_idx").on(t.usuarioId),
    index("token_uso_unico_pessoa_idx").on(t.pessoaId),
    check("token_uso_unico_hash_ck", sql`${t.hash} ~ '^[0-9a-f]{64}$'`),
    check(
      "token_uso_unico_finalidade_ck",
      sql`${t.finalidade} in ('redefinir_senha', 'primeiro_acesso', 'redefinir_senha_portal', 'representar_cliente_portal', 'link_agendamento', 'configurar_totp', 'confirmar_ajuste_financeiro')`,
    ),
  ],
);

export const logAcesso = pgTable(
  "log_acesso",
  {
    id: identidade(),
    usuarioId: usuarioRef().notNull(),
    escritorioId: escritorioId().references(() => escritorio.id),
    loginEm: timestamp("login_em", { withTimezone: true })
      .defaultNow()
      .notNull(),
    logoutEm: timestamp("logout_em", { withTimezone: true }),
    ip: inet("ip").notNull(),
    userAgent: text("user_agent").notNull(),
  },
  (t) => [
    index("log_acesso_usuario_idx").on(t.usuarioId),
    index("log_acesso_escritorio_idx").on(t.escritorioId, t.loginEm),
  ],
);
