import { contaCaixa, tipoContaCaixa } from "@curciol/db/schema";
import { Money } from "@curciol/shared/money";
import { and, eq, isNull, sql, type SQL } from "drizzle-orm";
import type { Contexto } from "../contexto.ts";
import {
  hojeFinanceiro,
  invalido,
  normalizarVencimento,
} from "./conta.regras.ts";
import type { TipoConta } from "./conta.persistencia.ts";

export type PeriodoFinanceiro = { inicio: string; fim: string };
type Valores = { entrada: string; saida: string };
type LinhaFluxo = Valores & {
  dia: string | null;
  tipo: "L" | "E" | "dia" | "atrasados";
  id: string | null;
  referencia: string | null;
  historico: string | null;
};
type LinhaProjetada = {
  dia: string;
  id: string;
  tipo: "L" | "E";
  referencia: string | null;
  historico: string | null;
} & Valores;

function normalizarPeriodo(periodo: PeriodoFinanceiro): PeriodoFinanceiro {
  const inicio = normalizarVencimento(periodo.inicio);
  const fim = normalizarVencimento(periodo.fim);
  if (inicio > fim)
    invalido("A data inicial deve ser anterior ou igual à data final.");
  return { inicio, fim };
}

function previsoes(escritorioId: bigint, fim: string) {
  return sql`
    with previsoes as (
      select l.id, 'L'::text as tipo, l.dt_vencimento as dia,
        case when t.codigo = 'receber' then coalesce(l.saldo, l.valor_total) else 0 end as entrada,
        case when t.codigo = 'pagar' then coalesce(l.saldo, l.valor_total) else 0 end as saida,
        concat_ws(' - ', d.nome, coalesce(c.atendimento_id::text, c.contrato_id::text, c.numero_documento)) as referencia,
        concat_ws(' / ', p.nome, c.descricao) as historico
      from lancamento l
      join conta c on c.escritorio_id = l.escritorio_id and c.id = l.conta_id
      join tipo_conta t on t.escritorio_id = c.escritorio_id and t.id = c.tipo_conta_id
      join pessoa p on p.escritorio_id = c.escritorio_id and p.id = c.pessoa_id
      join tipo_documento_financeiro d on d.escritorio_id = c.escritorio_id and d.id = c.tipo_documento_financeiro_id
      where l.escritorio_id = ${escritorioId}
        and l.dt_vencimento <= ${fim}::date and l.dt_pagamento is null
        and l.cancelado_em is null and c.cancelado_em is null and t.codigo in ('receber', 'pagar')
      union all
      select e.id, 'E'::text, e.data_previsao_compensacao, e.entrada_valor, e.saida_valor, null, e.historico
      from extrato e
      where e.escritorio_id = ${escritorioId} and e.data_previsao_compensacao <= ${fim}::date
        and not e.compensado and e.cancelado_em is null and e.estorno_de_id is null
    )
  `;
}

async function projetarFluxo(
  ctx: Contexto,
  periodo: PeriodoFinanceiro,
  formato: "analitico" | "sintetico",
) {
  const { inicio, fim } = normalizarPeriodo(periodo);
  const escritorioId = BigInt(ctx.escritorioId);
  const hoje = hojeFinanceiro(ctx.agora);
  // PENDENCIA PEND-030: o recorte mantém a projeção acumulada desde o saldo atual.
  const cte = previsoes(escritorioId, fim);
  return ctx.db.transaction(
    async (tx) => {
      const [caixas] = await tx
        .select({
          saldo: sql<string>`coalesce(sum(${contaCaixa.saldo}), 0)::text`,
        })
        .from(contaCaixa)
        .where(
          and(
            eq(contaCaixa.escritorioId, escritorioId),
            eq(contaCaixa.ativo, true),
            isNull(contaCaixa.excluidoEm),
          ),
        );
      const [resumo] = await tx.execute<{
        entrada: string;
        saida: string;
        anterior: string;
      }>(sql`
      ${cte}
      select
        coalesce(sum(entrada) filter (where dia <= ${hoje}::date), 0)::text as entrada,
        coalesce(sum(saida) filter (where dia <= ${hoje}::date), 0)::text as saida,
        coalesce(sum(entrada - saida) filter (where dia > ${hoje}::date and dia < ${inicio}::date), 0)::text as anterior
      from previsoes
    `);
      const periodoFuturo = sql`where dia > ${hoje}::date and dia >= ${inicio}::date`;
      const futuros: LinhaFluxo[] =
        formato === "analitico"
          ? await tx.execute<LinhaProjetada>(sql`
        ${cte}
        select dia::text, id::text, tipo, referencia, historico, entrada::text, saida::text
        from previsoes ${periodoFuturo} order by dia, tipo desc, id
      `)
          : (
              await tx.execute<{ dia: string } & Valores>(sql`
        ${cte}
        select dia::text, sum(entrada)::text as entrada, sum(saida)::text as saida
        from previsoes ${periodoFuturo} group by previsoes.dia order by previsoes.dia
      `)
            ).map((linha) => ({
              ...linha,
              tipo: "dia",
              id: null,
              referencia: null,
              historico: null,
            }));
      const atrasados: LinhaFluxo = {
        dia: null,
        tipo: "atrasados",
        id: null,
        referencia: null,
        historico: "Atrasados",
        entrada: resumo.entrada,
        saida: resumo.saida,
      };
      const saldoCaixas = Money.of(caixas.saldo);
      const saldoInicial = saldoCaixas.plus(resumo.anterior);
      let saldo = saldoInicial;
      const linhas = [atrasados, ...futuros].map(
        ({ entrada, saida, ...linha }) => {
          saldo = saldo.plus(entrada).minus(saida);
          return {
            ...linha,
            entradaValor: Money.of(entrada).toString(),
            saidaValor: Money.of(saida).toString(),
            saldo: saldo.toString(),
          };
        },
      );
      return {
        saldoCaixas: saldoCaixas.toString(),
        saldoInicial: saldoInicial.toString(),
        saldoFinal: saldo.toString(),
        atrasados: {
          entradaValor: linhas[0].entradaValor,
          saidaValor: linhas[0].saidaValor,
          saldo: Money.of(resumo.entrada).minus(resumo.saida).toString(),
        },
        linhas,
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export function fluxoAnalitico(ctx: Contexto, periodo: PeriodoFinanceiro) {
  return projetarFluxo(ctx, periodo, "analitico");
}

export function fluxoSintetico(ctx: Contexto, periodo: PeriodoFinanceiro) {
  return projetarFluxo(ctx, periodo, "sintetico");
}

export async function dashboardCaixas(ctx: Contexto) {
  const escritorioId = BigInt(ctx.escritorioId);
  const grupos = await ctx.db
    .select({
      tipo: tipoContaCaixa.codigo,
      saldo: sql<string>`sum(${contaCaixa.saldo})::text`,
      saldoNaoCompensado: sql<string>`sum(${contaCaixa.saldoNaoCompensado})::text`,
    })
    .from(contaCaixa)
    .innerJoin(
      tipoContaCaixa,
      and(
        eq(tipoContaCaixa.escritorioId, escritorioId),
        eq(tipoContaCaixa.id, contaCaixa.tipoContaCaixaId),
      ),
    )
    .where(
      and(
        eq(contaCaixa.escritorioId, escritorioId),
        eq(contaCaixa.ativo, true),
        isNull(contaCaixa.excluidoEm),
      ),
    )
    .groupBy(tipoContaCaixa.codigo);
  const porTipo = (["banco", "dinheiro"] as const).map((tipo) => {
    const grupo = grupos.find((g) => g.tipo === tipo);
    return {
      tipo,
      saldo: Money.of(grupo?.saldo ?? "0").toString(),
      saldoNaoCompensado: Money.of(grupo?.saldoNaoCompensado ?? "0").toString(),
    };
  });
  return {
    saldo: porTipo
      .reduce((total, caixa) => total.plus(caixa.saldo), Money.of("0"))
      .toString(),
    saldoNaoCompensado: porTipo
      .reduce(
        (total, caixa) => total.plus(caixa.saldoNaoCompensado),
        Money.of("0"),
      )
      .toString(),
    porTipo,
  };
}

type Agregado = {
  nivel: number;
  categoriaId: string | null;
  categoria: string | null;
  mes: string | null;
  dia: string | null;
  temPrimeira: boolean;
  primeiro: string;
  segundo: string;
  total: string;
};

async function indicadores(ctx: Contexto, base: SQL, comSerieDiaria = false) {
  const grupos = await ctx.db.execute<Agregado>(sql`
    with base as (${base})
    select ${comSerieDiaria ? sql`grouping(categoria_id, mes, dia)` : sql`grouping(categoria_id, mes) * 2 + 1`} as nivel, categoria_id::text as "categoriaId",
      categoria, mes, ${comSerieDiaria ? sql`dia` : sql`null::text as dia`}, bool_or(primeira) as "temPrimeira",
      coalesce(sum(valor) filter (where primeira), 0)::text as primeiro,
      coalesce(sum(valor) filter (where not primeira), 0)::text as segundo,
      coalesce(sum(valor), 0)::text as total
    from base
    group by grouping sets ((), (categoria_id, categoria), (mes)${comSerieDiaria ? sql`, (dia)` : sql.empty()})
    order by nivel, categoria, categoria_id, mes, dia
  `);
  const total = grupos.find((g) => g.nivel === 7)!;
  const categorias = grupos.filter((g) => g.nivel === 3);
  const meses = grupos.filter((g) => g.nivel === 5);
  function categoria(g: Agregado, valor: string) {
    return {
      id: g.categoriaId,
      nome: g.categoria ?? "Sem categoria",
      valor: Money.of(valor).toString(),
    };
  }
  return {
    primeiro: Money.of(total.primeiro).toString(),
    segundo: Money.of(total.segundo).toString(),
    total: Money.of(total.total).toString(),
    porCategoria: categorias.map((g) => categoria(g, g.total)),
    porMes: meses.map((g) => ({
      mes: g.mes!,
      valor: Money.of(g.total).toString(),
      primeiro: Money.of(g.primeiro).toString(),
      segundo: Money.of(g.segundo).toString(),
    })),
    seriesCompensadas: {
      porCategoria: categorias
        .filter((g) => g.temPrimeira)
        .map((g) => categoria(g, g.primeiro)),
      porMes: meses
        .filter((g) => g.temPrimeira)
        .map((g) => ({ mes: g.mes!, valor: Money.of(g.primeiro).toString() })),
      porDia: grupos
        .filter((g) => g.nivel === 6 && g.temPrimeira)
        .map((g) => ({ dia: g.dia!, valor: Money.of(g.primeiro).toString() })),
    },
  };
}

export async function dashboardContas(
  ctx: Contexto,
  tipo: TipoConta,
  periodo: PeriodoFinanceiro | null,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const intervalo = periodo && normalizarPeriodo(periodo);
  const hoje = hojeFinanceiro(ctx.agora);
  const {
    primeiro: vencidas,
    segundo: aVencer,
    porMes,
    total,
    porCategoria,
  } = await indicadores(
    ctx,
    sql`
    select cat.id as categoria_id, cat.nome as categoria, to_char(l.dt_vencimento, 'YYYY-MM') as mes,
      coalesce(l.saldo, l.valor_total) as valor, l.dt_vencimento < ${hoje}::date as primeira
    from lancamento l
    join conta c on c.escritorio_id = l.escritorio_id and c.id = l.conta_id
    join tipo_conta t on t.escritorio_id = c.escritorio_id and t.id = c.tipo_conta_id
    join categoria_conta cat on cat.escritorio_id = c.escritorio_id and cat.id = c.categoria_conta_id
    where l.escritorio_id = ${escritorioId} and t.codigo = ${tipo}
      ${intervalo ? sql`and l.dt_vencimento between ${intervalo.inicio}::date and ${intervalo.fim}::date` : sql.empty()}
      and l.dt_pagamento is null and l.cancelado_em is null and c.cancelado_em is null
  `,
  );
  return {
    total,
    porCategoria,
    vencidas,
    aVencer,
    porMes: porMes.map(({ primeiro, segundo, ...mes }) => ({
      ...mes,
      vencidas: primeiro,
      aVencer: segundo,
    })),
  };
}

export async function dashboardBaixas(
  ctx: Contexto,
  tipo: TipoConta,
  periodo: PeriodoFinanceiro | null,
  porData: "lancamento" | "compensacao" = "lancamento",
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const intervalo = periodo && normalizarPeriodo(periodo);
  const data =
    porData === "compensacao"
      ? sql`e.data_compensacao`
      : sql`e.data_lancamento`;
  const valor = tipo === "receber" ? sql`e.entrada_valor` : sql`e.saida_valor`;
  const manual = tipo === "receber" ? "entrada" : "saida";
  const {
    primeiro: compensado,
    segundo: pendente,
    porMes,
    ...totais
  } = await indicadores(
    ctx,
    sql`
    select cat.id as categoria_id, cat.nome as categoria, to_char(${data}, 'YYYY-MM') as mes, to_char(${data}, 'YYYY-MM-DD') as dia,
      ${valor} as valor, e.compensado as primeira
    from extrato e
    join tipo_extrato t on t.escritorio_id = e.escritorio_id and t.id = e.tipo_extrato_id
    left join categoria_conta cat on cat.escritorio_id = e.escritorio_id and cat.id = e.categoria_conta_id
    where e.escritorio_id = ${escritorioId} and t.codigo in (${tipo}, ${manual})
      and ${data} is not null
      ${intervalo ? sql`and ${data} between ${intervalo.inicio}::date and ${intervalo.fim}::date` : sql.empty()}
      and e.cancelado_em is null and e.estorno_de_id is null
  `,
    true,
  );
  return {
    ...totais,
    compensado,
    pendente,
    porMes: porMes.map(({ primeiro, segundo, ...mes }) => ({
      ...mes,
      compensado: primeiro,
      pendente: segundo,
    })),
  };
}
