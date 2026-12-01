import type { TransactionSql } from "postgres";

export async function recalcularTotaisAtendimento(
  tx: TransactionSql,
  escritorio: string,
) {
  await tx`
    update public.atendimento a set valor_total = coalesce((
      select sum(round(linha.valor * linha.quantidade, 2))
      from public.atendimento_procedimento linha
      where linha.atendimento_id = a.id and linha.escritorio_id = a.escritorio_id
    ), 0)
    where a.escritorio_id = ${escritorio}::bigint
  `;
}
