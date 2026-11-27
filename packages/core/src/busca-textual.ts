import { sql } from "drizzle-orm";

export function contemTexto(campo: unknown, busca: string) {
  const limpa = busca.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const marcas = "[\u0300-\u036f]";
  return sql`strpos(regexp_replace(lower(normalize(coalesce(${campo}, ''), NFD)), ${marcas}, '', 'g'), ${limpa}) > 0`;
}
