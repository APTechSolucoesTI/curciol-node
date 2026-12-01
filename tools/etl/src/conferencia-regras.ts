import type { TransactionSql } from "postgres";
import { comparar } from "./conferencia.ts";

export async function conferirParcerias(
  tx: TransactionSql,
  escritorio: string,
) {
  const somas = await tx<{ chave: string; percentual: string }[]>`
    select 'Parceria ' || p.id || ', ' || etapa.periodo as chave,
      (coalesce(sum(etapa.percentual), 0) * 100)::text as percentual
    from public.parceria_levantamento p
    left join public.parceria_levantamento_participante i
      on i.parceria_levantamento_id = p.id and i.escritorio_id = p.escritorio_id
    cross join lateral (
      select v.periodo, v.percentual from (values
        ('fixa', i.percentual), ('antes', i.percentual_antes),
        ('entre', case i.nivel when 'FIXO' then i.percentual_antes
          when 'MARCO1' then i.percentual_depois when 'MARCO2' then i.percentual_antes
          else i.percentual_entre end),
        ('depois', case i.nivel when 'FIXO' then i.percentual_antes else i.percentual_depois end)
      ) v(periodo, percentual)
      where (p.tipo = 'FIXA' and v.periodo = 'fixa') or (p.tipo = 'TEMPORAL' and v.periodo <> 'fixa')
    ) etapa
    where p.escritorio_id = ${escritorio}::bigint
    group by p.id, etapa.periodo order by p.id, etapa.periodo
  `;
  return somas.map(({ chave, percentual }) =>
    comparar("Percentuais por período de parceria", chave, "100", percentual),
  );
}

async function processosVisiveis(
  tx: TransactionSql,
  schema: "legacy" | "public",
  escritorio: string,
  clientes: string[],
) {
  const nome = tx(schema);
  const escopo =
    schema === "public"
      ? tx`and x.escritorio_id = ${escritorio}::bigint`
      : tx``;
  const visivel =
    schema === "public"
      ? tx`x.exibir_cliente`
      : tx`upper(btrim(x.exibir_cliente)) in ('S','T')`;
  return tx<{ cliente_id: string; processos: string }[]>`
    with recursive origem as (
      select distinct cp.cliente_id, x.processo_id
      from ${nome}.contrato_pessoa cp
      join ${nome}.contrato c on c.id = cp.contrato_id and c.escritorio_id = ${escritorio}::bigint
      join ${nome}.contrato_processo x on x.contrato_id = c.id ${escopo}
      where cp.cliente_id = any(${clientes}::bigint[])
        ${schema === "public" ? tx`and cp.escritorio_id = c.escritorio_id` : tx``}
    ), arvore as (
      select o.cliente_id, o.processo_id as origem, o.processo_id as atual, array[o.processo_id] as visitados
      from origem o
      union all
      select a.cliente_id, a.origem, x.processo_principal_id, a.visitados || x.processo_principal_id
      from arvore a join ${nome}.processo_vinculo x on x.processo_incidente_id = a.atual ${escopo}
      where array_length(a.visitados, 1) <= 51 and x.processo_principal_id is not null
        and not (x.processo_principal_id = any(a.visitados))
    ), permitidos as (
      select a.cliente_id, a.origem
      from arvore a left join ${nome}.processo x on x.id = a.atual ${escopo}
      group by a.cliente_id, a.origem
      having bool_and(coalesce(${visivel}, false)) and max(array_length(a.visitados, 1)) <= 51
    )
    select cliente_id::text, string_agg(origem::text, ', ' order by origem) as processos
    from permitidos group by cliente_id
  `;
}

export async function conferirPortal(tx: TransactionSql, escritorio: string) {
  const amostra = await tx<{ id: string }[]>`
    select distinct l.cliente_id::text as id, l.cliente_id as ordem
    from legacy.contrato_pessoa l
    join legacy.contrato c on c.id = l.contrato_id and c.escritorio_id = ${escritorio}::bigint
    order by ordem limit 50
  `;
  const clientes = amostra.map(({ id }) => id);
  const anterior = new Map(
    (await processosVisiveis(tx, "legacy", escritorio, clientes)).map(
      ({ cliente_id, processos }) => [cliente_id, processos],
    ),
  );
  const atual = new Map(
    (await processosVisiveis(tx, "public", escritorio, clientes)).map(
      ({ cliente_id, processos }) => [cliente_id, processos],
    ),
  );
  return clientes.map((id) =>
    comparar(
      "Processos por cliente no portal",
      `Cliente ${id}`,
      anterior.get(id) ?? "Nenhum",
      atual.get(id) ?? "Nenhum",
    ),
  );
}
