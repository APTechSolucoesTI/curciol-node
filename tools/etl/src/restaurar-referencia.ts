import type { Fragment, TransactionSql } from "postgres";

export async function restaurarReferencia(
  tx: TransactionSql,
  escritorio: string,
  origem: string,
  coluna: string,
  referenciada: string,
  fonteLegada?: Fragment,
) {
  const fonte = fonteLegada ?? tx("l." + coluna);
  await tx`
    update public.${tx(origem)} o set ${tx(coluna)} = r.id
    from legacy.${tx(origem)} l
    join public.${tx(referenciada)} r on r.id = ${fonte} and r.escritorio_id = ${escritorio}::bigint
    where o.id = l.id and o.escritorio_id = r.escritorio_id
  `;
  await tx`
    insert into etl.quarentena (tabela, legacy_id, motivo)
    select ${origem}, l.id::text, ${"Referência legada ausente em " + coluna + "."}
    from legacy.${tx(origem)} l join public.${tx(origem)} o
      on o.id = l.id and o.escritorio_id = ${escritorio}::bigint
    where ${fonte} is not null and ${tx("o." + coluna)} is null
    on conflict do nothing
  `;
}
