import type { TransactionSql } from "postgres";

export async function registrarQuarentena(
  tx: TransactionSql,
  tabela: string,
  id: string,
  motivo: string,
) {
  await tx`insert into etl.quarentena (tabela, legacy_id, motivo)
    values (${tabela}, ${id}, ${motivo}) on conflict do nothing`;
}
