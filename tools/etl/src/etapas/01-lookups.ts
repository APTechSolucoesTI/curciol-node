import { ErroEtl } from "../erro.ts";
import { mapas, mapearLookup } from "../mapas/index.ts";
import type { Etapa } from "./tipos.ts";

export const lookups: Etapa = {
  numero: "01",
  nome: "lookups",
  async importar(tx) {
    for (const [tabela, entradas] of Object.entries(mapas)) {
      const coluna =
        tabela === "publicacao_etapa"
          ? "etapa_nome"
          : tabela === "system_group"
            ? "name"
            : tabela === "unidade_indexador"
              ? "simbolo"
              : "nome";
      const [origem] = await tx<{ existe: boolean }[]>`
        select to_regclass(format('%I.%I', 'legacy', ${tabela}::text)) is not null as existe
      `;
      if (!origem.existe)
        throw new ErroEtl(`Tabela legacy.${tabela} ausente na cópia bruta.`);
      const linhas = await tx<{ id: string; nome: string | null }[]>`
        select id::text, ${tx(coluna)} as nome from legacy.${tx(tabela)} order by id
      `;
      const mapeadas = linhas.map(({ id, nome }) => ({
        legacy_id: id,
        legacy_nome: nome,
        novo_codigo: mapearLookup(tabela, BigInt(id), nome ?? "", entradas),
      }));
      const destino = tx(`map_${tabela}`);
      await tx`
        create table if not exists etl.${destino} (
          legacy_id bigint primary key,
          legacy_nome text,
          novo_codigo text
        )
      `;
      await tx`truncate table etl.${destino}`;
      if (mapeadas.length) {
        await tx`insert into etl.${destino} ${tx(mapeadas, "legacy_id", "legacy_nome", "novo_codigo")}`;
      }
    }
  },
};
