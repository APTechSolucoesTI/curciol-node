import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  varchar,
} from "drizzle-orm/pg-core";
import {
  colunasAuditoria,
  escritorioId,
  identidade,
  referenciaLocal,
} from "./_comum.ts";
import { pessoa } from "./pessoas.ts";
import { escritorio } from "./plataforma.ts";

export const portalAcesso = pgTable(
  "portal_acesso",
  {
    id: identidade(),
    escritorioId: escritorioId().references(() => escritorio.id),
    pessoaId: bigint("pessoa_id", { mode: "bigint" }).notNull(),
    login: varchar("login", { length: 14 }).notNull(),
    senhaHash: text("senha_hash"),
    senhaAlgoritmo: text("senha_algoritmo", {
      enum: ["argon2id", "bcrypt_legado"],
    }),
    ativo: boolean("ativo").notNull().default(true),
    ultimoAcessoEm: timestamp("ultimo_acesso_em", { withTimezone: true }),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("portal_acesso_pessoa_fk", t, t.pessoaId, pessoa),
    unique("portal_acesso_pessoa_uk").on(t.escritorioId, t.pessoaId),
    index("portal_acesso_login_idx").on(t.escritorioId, t.login),
    check("portal_acesso_login_ck", sql`${t.login} ~ '^[0-9]{11}([0-9]{3})?$'`),
    check(
      "portal_acesso_senha_ck",
      sql`
    (${t.senhaHash} is null and ${t.senhaAlgoritmo} is null)
    or (${t.senhaHash} is not null and ${t.senhaAlgoritmo} is not null and ${t.senhaAlgoritmo} in ('argon2id', 'bcrypt_legado'))
  `,
    ),
  ],
);
