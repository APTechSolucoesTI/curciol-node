import type { TransactionSql } from "postgres";

const fusoLegado = "America/Sao_Paulo";

export function transformarColuna(
  tx: TransactionSql,
  coluna: string,
  tipo: "nfc" | "digitos" | "booleano" | "hora-sp",
) {
  const valor = tx(coluna);
  switch (tipo) {
    case "nfc":
      return tx`normalize(${valor}, NFC)`;
    case "digitos":
      return tx`nullif(regexp_replace(${valor}, '[^0-9]', '', 'g'), '')`;
    case "booleano":
      return tx`case upper(btrim(${valor}))
        when 'S' then true when 'T' then true
        when 'N' then false when 'F' then false end`;
    case "hora-sp":
      return tx`(${valor} at time zone ${fusoLegado}::text)`;
  }
}

export async function registrarArredondamentos(
  tx: TransactionSql,
  tabela: string,
  coluna: string,
  casas: 2 | 8,
) {
  const valor = tx(coluna);
  await tx`
    insert into etl.diferencas (tabela, legacy_id, coluna, valor_legado, valor_novo)
    select ${tabela}, id::text, ${coluna}, ${valor}::numeric, round(${valor}::numeric, ${casas}::integer)
    from legacy.${tx(tabela)}
    where ${valor}::text not in ('NaN', 'Infinity', '-Infinity')
      and abs(${valor}::numeric - round(${valor}::numeric, ${casas}::integer)) > 0.000001
    on conflict (tabela, legacy_id, coluna) do update
      set valor_legado = excluded.valor_legado, valor_novo = excluded.valor_novo
  `;
}
