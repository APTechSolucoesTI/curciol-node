import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { bytea, colunasAuditoria, identidade } from "./_comum.ts";
import { pessoa } from "./pessoas.ts";

export const usuario = pgTable(
  "usuario",
  {
    id: identidade(),
    nome: text("nome").notNull(),
    login: text("login").notNull(),
    email: text("email"),
    senhaHash: text("senha_hash").notNull(),
    senhaAlgoritmo: text("senha_algoritmo", {
      enum: ["argon2id", "bcrypt_legado", "md5_legado"],
    })
      .default("argon2id")
      .notNull(),
    precisaRedefinir: boolean("precisa_redefinir").default(false).notNull(),
    totpSegredoCifrado: bytea("totp_segredo_cifrado"),
    totpAtivo: boolean("totp_ativo").default(false).notNull(),
    totpUltimoPasso: bigint("totp_ultimo_passo", { mode: "number" }),
    ativo: boolean("ativo").default(true).notNull(),
    pessoaId: bigint("pessoa_id", { mode: "bigint" }).references(
      () => pessoa.id,
    ),
    ultimoAcessoEm: timestamp("ultimo_acesso_em", { withTimezone: true }),
    ...colunasAuditoria(),
  },
  (t) => [
    index("usuario_pessoa_idx").on(t.pessoaId),
    uniqueIndex("usuario_login_ci_uidx").on(sql`lower(${t.login})`),
    uniqueIndex("usuario_email_ci_uidx")
      .on(sql`lower(${t.email})`)
      .where(sql`${t.email} is not null`),
    check(
      "usuario_senha_algoritmo_ck",
      sql`${t.senhaAlgoritmo} in ('argon2id', 'bcrypt_legado', 'md5_legado')`,
    ),
  ],
);
