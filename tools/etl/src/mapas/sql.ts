import type { TransactionSql } from "postgres";
import type { mapas } from "./index.ts";

export function codigoLegado(tx: TransactionSql, tabela: keyof typeof mapas) {
  return tx`(select novo_codigo from etl.${tx("map_" + tabela)} where legacy_id = l.id)`;
}
