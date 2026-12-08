import {
  agenda,
  agendamento,
  agendamentoProcedimento,
  estadoAgenda,
  parceiro,
  procedimento,
} from "@curciol/db/schema";
import type { FiltroDashboard } from "@curciol/shared/dashboards";
import { Money } from "@curciol/shared/money";
import { and, asc, count, desc, eq, sql, sum } from "drizzle-orm";
import { exigir } from "../autorizacao.ts";
import type { Contexto } from "../contexto.ts";
import {
  agendaDoAgendamento,
  escopoDosAgendamentos,
  estadoDoAgendamento,
  formatarDashboard,
  faixaDashboard,
  periodoDashboard,
  prepararDashboard,
} from "./dashboard-dados.ts";

export async function consultarDashboardAgenda(
  ctx: Contexto,
  filtro: FiltroDashboard,
) {
  exigir(ctx, "dashboard-agendamento:ver");
  return ctx.db.transaction(
    async (tx) => {
      const escopo = await prepararDashboard(ctx, tx, filtro);
      const { escritorioId } = escopo;
      const reservas = tx.$with("reservas").as(
        tx
          .select({
            id: agendamento.id,
            agendaId: sql<bigint>`${agenda.id}`
              .mapWith(agenda.id)
              .as("agenda_id"),
            agendaCor: sql<string | null>`${agenda.cor}`.as("agenda_cor"),
            agendaNome: sql<string>`${agenda.nome}`.as("agenda_nome"),
            faixa: faixaDashboard(agendamento.dtInicial, escopo),
          })
          .from(agendamento)
          .innerJoin(agenda, agendaDoAgendamento(escritorioId))
          .innerJoin(estadoAgenda, estadoDoAgendamento(escritorioId))
          .where(
            and(
              escopoDosAgendamentos(escopo),
              periodoDashboard(agendamento.dtInicial, escopo),
            ),
          ),
      );
      const itemDaReserva = and(
        eq(agendamentoProcedimento.escritorioId, escritorioId),
        eq(agendamentoProcedimento.agendamentoId, reservas.id),
      );
      const acumulado = sum(agendamentoProcedimento.valorTotal);
      const [agendas, procedimentos, porMes, parceiros] = await Promise.all([
        tx
          .with(reservas)
          .select({
            id: reservas.agendaId,
            cor: reservas.agendaCor,
            nome: reservas.agendaNome,
            valor: acumulado,
          })
          .from(reservas)
          .leftJoin(agendamentoProcedimento, itemDaReserva)
          .groupBy(reservas.agendaId, reservas.agendaCor, reservas.agendaNome)
          .orderBy(
            asc(sql`coalesce(${acumulado}, 0)`),
            asc(reservas.agendaNome),
          ),
        tx
          .with(reservas)
          .select({ nome: procedimento.nome, valor: acumulado })
          .from(reservas)
          .innerJoin(agendamentoProcedimento, itemDaReserva)
          .innerJoin(
            procedimento,
            and(
              eq(procedimento.escritorioId, escritorioId),
              eq(procedimento.id, agendamentoProcedimento.procedimentoId),
            ),
          )
          .groupBy(procedimento.nome)
          .orderBy(desc(acumulado), asc(procedimento.nome)),
        tx
          .with(reservas)
          .select({ faixa: reservas.faixa, quantidade: count() })
          .from(reservas)
          .groupBy(reservas.faixa)
          .orderBy(asc(reservas.faixa)),
        tx
          .with(reservas)
          .select({ nome: parceiro.nome, valor: acumulado })
          .from(reservas)
          .innerJoin(agendamentoProcedimento, itemDaReserva)
          .innerJoin(
            parceiro,
            and(
              eq(parceiro.escritorioId, escritorioId),
              eq(parceiro.id, agendamentoProcedimento.parceiroId),
            ),
          )
          .groupBy(parceiro.nome)
          .orderBy(desc(acumulado), asc(parceiro.nome)),
      ]);
      return {
        ...formatarDashboard(escopo, agendas, procedimentos, porMes),
        porParceiro: parceiros.map(({ nome, valor }) => ({
          nome,
          valor: Money.of(valor ?? "0").toString(),
        })),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
