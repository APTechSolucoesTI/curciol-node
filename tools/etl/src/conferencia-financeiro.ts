import type { TransactionSql } from "postgres";
import { comparar, type LinhaConferencia } from "./conferencia.ts";

type Valores = { chave: string; esperado: string; encontrado: string };

// Uma ocorrência aceita só retira o valor de origem se o registro foi excluído da carga.
function ausenteAceito(tx: TransactionSql, tabela: string, escritorio: string) {
  return tx`exists (select 1 from etl.quarentena q
    where q.tabela = ${tabela} and q.legacy_id = l.id::text and q.aceita)
    and not exists (select 1 from public.${tx(tabela)} d
      where d.id = l.id and d.escritorio_id = ${escritorio}::bigint)`;
}

export async function conferirContas(
  tx: TransactionSql,
  escritorio: string,
): Promise<LinhaConferencia[]> {
  const linhas = await tx<Valores[]>`
    with legado as (
      select 'Contas' as recurso, l.tipo_conta_id,
        case when upper(btrim(l.quitada)) in ('S','T') then 'quitadas' else 'abertas' end as situacao,
        sum(round(l.total_conta::numeric, 2)) as valor
      from legacy.conta l where l.escritorio_id = ${escritorio}::bigint
        and not (${ausenteAceito(tx, "conta", escritorio)})
      group by 1, 2, 3
      union all
      select 'Lançamentos', c.tipo_conta_id,
        case when l.dt_pagamento is not null then 'quitados' else 'abertos' end,
        sum(round(l.valor::numeric, 2))
      from legacy.lancamento l join legacy.conta c on c.id = l.conta_id and c.escritorio_id = ${escritorio}::bigint
      where coalesce(upper(btrim(l.cancelado)), 'N') not in ('S','T')
        and not (${ausenteAceito(tx, "lancamento", escritorio)})
      group by 1, 2, 3
    ), novo as (
      select 'Contas' as recurso, l.tipo_conta_id,
        case when l.quitada then 'quitadas' else 'abertas' end as situacao,
        sum(l.total_conta) as valor
      from public.conta l where l.escritorio_id = ${escritorio}::bigint and l.cancelado_em is null
      group by 1, 2, 3
      union all
      select 'Lançamentos', c.tipo_conta_id,
        case when l.dt_pagamento is not null then 'quitados' else 'abertos' end,
        sum(l.valor)
      from public.lancamento l join public.conta c on c.id = l.conta_id and c.escritorio_id = l.escritorio_id
      where l.escritorio_id = ${escritorio}::bigint and l.cancelado_em is null
      group by 1, 2, 3
    )
    select format('%s do tipo %s %s', coalesce(a.recurso, b.recurso),
      coalesce(t.codigo, coalesce(a.tipo_conta_id, b.tipo_conta_id)::text), coalesce(a.situacao, b.situacao)) as chave,
      coalesce(a.valor, 0)::text as esperado, coalesce(b.valor, 0)::text as encontrado
    from legado a full join novo b using (recurso, tipo_conta_id, situacao)
    left join public.tipo_conta t on t.escritorio_id = ${escritorio}::bigint and t.id = coalesce(a.tipo_conta_id, b.tipo_conta_id)
    order by chave
  `;
  return linhas.map(({ chave, esperado, encontrado }) =>
    comparar("Contas e lançamentos", chave, esperado, encontrado),
  );
}

export async function conferirSaldos(
  tx: TransactionSql,
  escritorio: string,
): Promise<LinhaConferencia[]> {
  const linhas = await tx<
    {
      id: string;
      legado: string | null;
      novo: string | null;
      saldo_legado: string | null;
      saldo_novo: string | null;
    }[]
  >`
    with extrato_legado as (
      select l.conta_caixa_id,
        sum(coalesce(round(l.entrada_valor::numeric, 2), 0) - coalesce(round(l.saida_valor::numeric, 2), 0)) as movimento
      from legacy.extrato l
      where l.escritorio_id = ${escritorio}::bigint and upper(btrim(l.compensado)) in ('S','T')
        and not (${ausenteAceito(tx, "extrato", escritorio)})
      group by l.conta_caixa_id
    ), extrato_novo as (
      select conta_caixa_id, sum(entrada_valor - saida_valor) as movimento
      from public.extrato
      where escritorio_id = ${escritorio}::bigint and compensado and cancelado_em is null
      group by conta_caixa_id
    ), caixa_legado as (
      select l.id, round(l.saldo_inicial::numeric, 2) + coalesce(e.movimento, 0) as recalculado,
        round(coalesce(l.saldo_instantaneo, l.saldo_inicial)::numeric, 2) as registrado
      from legacy.conta_caixa l left join extrato_legado e on e.conta_caixa_id = l.id
      where not (${ausenteAceito(tx, "conta_caixa", escritorio)})
    ), caixa_novo as (
      select c.id, c.saldo_inicial + coalesce(e.movimento, 0) as recalculado, c.saldo as registrado
      from public.conta_caixa c left join extrato_novo e on e.conta_caixa_id = c.id
      where c.escritorio_id = ${escritorio}::bigint
    )
    select coalesce(l.id, n.id)::text as id, l.recalculado::text as legado, n.recalculado::text as novo,
      l.registrado::text as saldo_legado, n.registrado::text as saldo_novo
    from caixa_legado l full join caixa_novo n using (id) order by coalesce(l.id,n.id)
  `;
  return linhas.flatMap(({ id, legado, novo, saldo_legado, saldo_novo }) => {
    const secao = "Saldos por conta-caixa";
    const linhas = [
      comparar(
        secao,
        `Caixa ${id}, saldos recalculados`,
        legado ?? "Ausente",
        novo ?? "Ausente",
      ),
    ];
    if (legado !== null)
      linhas.push(
        comparar(
          secao,
          `Caixa ${id}, saldo registrado no legado`,
          legado,
          saldo_legado ?? "Ausente",
        ),
      );
    if (novo !== null)
      linhas.push(
        comparar(
          secao,
          `Caixa ${id}, saldo registrado no destino`,
          novo,
          saldo_novo ?? "Ausente",
        ),
      );
    return linhas;
  });
}

export async function conferirLevantamentos(
  tx: TransactionSql,
  escritorio: string,
) {
  const totais = await tx<Valores[]>`
    with legado as (
      select sum(l.z) as z, sum(l.aa) as aa, sum(l.ac) as ac, sum(l.ad) as ad
      from legacy.levantamento_financeiro l
      where not (${ausenteAceito(tx, "levantamento_financeiro", escritorio)})
    ), novo as (
      select sum(z) as z, sum(aa) as aa, sum(ac) as ac, sum(ad) as ad
      from public.levantamento_financeiro where escritorio_id = ${escritorio}::bigint
    )
    select v.chave, coalesce(v.a, 0)::text as esperado, coalesce(v.b, 0)::text as encontrado
    from legado l, novo n, lateral (values
      ('z', l.z, n.z), ('aa', l.aa, n.aa), ('ac', l.ac, n.ac), ('ad', l.ad, n.ad)
    ) as v(chave, a, b)
  `;
  const repasses = await tx<Valores[]>`
    with legado as (
      select l.levantamento_financeiro_id, sum(l.valor) as valor
      from legacy.levantamento_financeiro_repasse l
      where not (${ausenteAceito(tx, "levantamento_financeiro_repasse", escritorio)})
      group by l.levantamento_financeiro_id
    ), novo as (
      select levantamento_financeiro_id, sum(valor) as valor
      from public.levantamento_financeiro_repasse where escritorio_id = ${escritorio}::bigint
      group by levantamento_financeiro_id
    )
    select 'Ficha ' || coalesce(l.levantamento_financeiro_id, n.levantamento_financeiro_id) as chave,
      coalesce(l.valor, 0)::text as esperado, coalesce(n.valor, 0)::text as encontrado
    from legado l full join novo n using (levantamento_financeiro_id) order by coalesce(l.levantamento_financeiro_id, n.levantamento_financeiro_id)
  `;
  return [
    ...totais.map(({ chave, esperado, encontrado }) =>
      comparar("Levantamentos", chave, esperado, encontrado),
    ),
    ...repasses.map(({ chave, esperado, encontrado }) =>
      comparar("Repasses por ficha", chave, esperado, encontrado),
    ),
  ];
}
