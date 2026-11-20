import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  pgTable,
  text,
  varchar,
} from "drizzle-orm/pg-core";
import { colunasAuditoria, exclusaoLogica, identidade } from "./_comum.ts";

export const estado = pgTable("estado", {
  id: identidade(),
  nome: text("nome").notNull(),
  sigla: varchar("sigla", { length: 2 }).notNull().unique(),
  codigoIbge: text("codigo_ibge").unique(),
  excluidoEm: exclusaoLogica(),
  ...colunasAuditoria(),
});

export const cidade = pgTable(
  "cidade",
  {
    id: identidade(),
    estadoId: bigint("estado_id", { mode: "bigint" })
      .notNull()
      .references(() => estado.id),
    nome: text("nome").notNull(),
    codigoIbge: text("codigo_ibge").notNull().unique(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [index("cidade_estado_nome_idx").on(t.estadoId, t.nome)],
);

export const cepCache = pgTable(
  "cep_cache",
  {
    id: identidade(),
    cep: varchar("cep", { length: 8 }).notNull().unique(),
    codigoIbge: text("codigo_ibge"),
    rua: text("rua"),
    cidade: text("cidade"),
    bairro: text("bairro"),
    uf: varchar("uf", { length: 2 }),
    cidadeId: bigint("cidade_id", { mode: "bigint" }).references(
      () => cidade.id,
    ),
  },
  (t) => [
    check("cep_cache_formato_ck", sql`${t.cep} ~ '^[0-9]{8}$'`),
    index("cep_cache_cidade_idx").on(t.cidadeId),
  ],
);
