import { agenda, agendamento, estadoAgenda } from "@curciol/db/schema";
import type { FiltroDashboard } from "@curciol/shared/dashboards";
import { dataISOEmSP, TZ } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { Money } from "@curciol/shared/money";
import { and, eq, isNull, notInArray, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Contexto } from "../contexto.ts";
import type { TxTarefa } from "./tarefa-dados.ts";

export async function prepararDashboard(
  ctx: Contexto,
  tx: TxTarefa,
  filtro: FiltroDashboard,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const [anoAtual, mesAtual] = dataISOEmSP(ctx.agora).split("-");
  const ano = filtro.periodo === "todos" ? null : (filtro.ano ?? anoAtual);
  // PENDENCIA PEND-087: selecionar apenas o ano abrange todos os seus meses.
  const mes =
    ano === null ? null : (filtro.mes ?? (filtro.ano ? null : mesAtual));
  const agendaId =
    filtro.agendaId === undefined ? null : BigInt(filtro.agendaId);
  if (agendaId !== null) {
    const [local] = await tx
      .select({ id: agenda.id })
      .from(agenda)
      .where(
        and(eq(agenda.escritorioId, escritorioId), eq(agenda.id, agendaId)),
      );
    if (!local)
      throw new ErroNegocio(
        "agenda_registro_nao_encontrado",
        "Agenda não encontrada.",
        404,
      );
  }
  return { escritorioId, agendaId, ano, mes };
}

type EscopoDashboard = Awaited<ReturnType<typeof prepararDashboard>>;

export function escopoDosAgendamentos({
  escritorioId,
  agendaId,
}: EscopoDashboard) {
  return and(
    eq(agendamento.escritorioId, escritorioId),
    isNull(agendamento.excluidoEm),
    notInArray(estadoAgenda.codigo, ["cancelado", "nao_compareceu"]),
    agendaId === null ? undefined : eq(agendamento.agendaId, agendaId),
  );
}

export function estadoDoAgendamento(escritorioId: bigint) {
  return and(
    eq(estadoAgenda.escritorioId, escritorioId),
    eq(estadoAgenda.id, agendamento.estadoAgendaId),
  );
}

export function agendaDoAgendamento(escritorioId: bigint) {
  return and(
    eq(agenda.escritorioId, escritorioId),
    eq(agenda.id, agendamento.agendaId),
  );
}

export function periodoDashboard(
  data: PgColumn,
  { ano, mes }: EscopoDashboard,
) {
  if (ano === null) return undefined;
  const dia = `${ano}-${mes ?? "01"}-01`;
  const duracao = mes ? "1 month" : "1 year";
  return sql`${data} >= timezone(${TZ}, ${dia}::date::timestamp)
    and ${data} < timezone(${TZ}, ${dia}::date + ${duracao}::interval)`;
}

export function faixaDashboard(data: PgColumn, { mes }: EscopoDashboard) {
  return sql<string>`to_char(timezone(${TZ}, ${data}), ${mes ? "YYYY-MM-DD" : "YYYY-MM"})`.as(
    "faixa",
  );
}

export function formatarDashboard(
  { ano, mes, agendaId }: EscopoDashboard,
  agendas: {
    id: bigint;
    nome: string;
    cor: string | null;
    valor: string | null;
  }[],
  procedimentos: { nome: string; valor: string | null }[],
  serie: { faixa: string; quantidade: number }[],
) {
  const valorMonetario = ({
    nome,
    valor,
  }: {
    nome: string;
    valor: string | null;
  }) => ({ nome, valor: Money.of(valor ?? "0").toString() });
  const meses = new Map<string, number>();
  for (const { faixa, quantidade } of serie) {
    const chave = faixa.slice(0, 7);
    meses.set(chave, (meses.get(chave) ?? 0) + quantidade);
  }
  return {
    filtro: { ano, mes, agendaId: agendaId?.toString() ?? null },
    quantidade: serie.reduce((total, item) => total + item.quantidade, 0),
    totalBruto: agendas
      .reduce((total, { valor }) => total.plus(valor ?? "0"), Money.of("0"))
      .toString(),
    porAgenda: agendas.map((item) => ({
      ...valorMonetario(item),
      id: String(item.id),
      cor: item.cor,
    })),
    porProcedimento: procedimentos.map(valorMonetario),
    porMes: [...meses].map(([mes, quantidade]) => ({ mes, quantidade })),
    porDia: mes
      ? serie.map(({ faixa: dia, quantidade }) => ({ dia, quantidade }))
      : [],
  };
}
