import {
  bigint,
  customType,
  foreignKey,
  numeric,
  timestamp,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

export const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

export function identidade() {
  return bigint("id", { mode: "bigint" })
    .primaryKey()
    .generatedByDefaultAsIdentity();
}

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

export function referenciaLocal(
  nome: string,
  origem: { escritorioId: AnyPgColumn },
  coluna: AnyPgColumn,
  destino: { escritorioId: AnyPgColumn; id: AnyPgColumn },
) {
  return foreignKey({
    name: nome,
    columns: [origem.escritorioId, coluna],
    foreignColumns: [destino.escritorioId, destino.id],
  });
}
