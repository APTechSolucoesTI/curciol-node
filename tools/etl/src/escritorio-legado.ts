import type { TransactionSql } from "postgres";
import { ErroEtl } from "./erro.ts";

export async function identificarEscritorioLegado(tx: TransactionSql) {
  // PENDENCIA PEND-093: estas tabelas do dump não indicam unidade.
  const escritorios = await tx<
    { id: string }[]
  >`select id::text from public.escritorio order by id limit 2`;
  if (escritorios.length !== 1)
    throw new ErroEtl(
      "O domínio legado sem unidade exige exatamente um escritório no destino.",
    );
  return escritorios[0].id;
}
