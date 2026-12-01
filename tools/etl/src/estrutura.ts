import type { TransactionSql } from "postgres";

export async function prepararEstrutura(tx: TransactionSql) {
  await tx`create schema if not exists legacy`;
  await tx`create schema if not exists etl`;
  await tx`
    create table if not exists etl.quarentena (
      tabela text not null,
      legacy_id text not null,
      motivo text not null,
      aceita boolean not null default false,
      primary key (tabela, legacy_id, motivo)
    )
  `;
  await tx`
    create table if not exists etl.diferencas (
      tabela text not null,
      legacy_id text not null,
      coluna text not null,
      valor_legado numeric not null,
      valor_novo numeric not null,
      primary key (tabela, legacy_id, coluna)
    )
  `;
}
