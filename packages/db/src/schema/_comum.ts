import { bigint, numeric, timestamp } from "drizzle-orm/pg-core";

export function colunasAuditoria() {
  return {
    criadoEm: timestamp("criado_em", { withTimezone: true })
      .defaultNow()
      .notNull(),
    criadoPor: bigint("criado_por", { mode: "bigint" }),
    atualizadoEm: timestamp("atualizado_em", { withTimezone: true }),
    atualizadoPor: bigint("atualizado_por", { mode: "bigint" }),
  };
}

export function escritorioId() {
  return bigint("escritorio_id", { mode: "bigint" }).notNull();
}

export function exclusaoLogica() {
  return timestamp("excluido_em", { withTimezone: true });
}

export function dinheiro(nome: string) {
  return numeric(nome, { precision: 14, scale: 2 });
}

export function percentual(nome: string) {
  return numeric(nome, { precision: 12, scale: 8 });
}
