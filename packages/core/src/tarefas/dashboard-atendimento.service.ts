import {
  agenda,
  agendamento,
  atendimento,
  atendimentoProcedimento,
  estadoAgenda,
  procedimento,
} from "@curciol/db/schema";
import type { FiltroDashboard } from "@curciol/shared/dashboards";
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

export async function consultarDashboardAtendimento(
  ctx: Contexto,
  filtro: FiltroDashboard,
) {
  exigir(ctx, "dashboard-atendimento:ver");
  return ctx.db.transaction(
    async (tx) => {
      const escopo = await prepararDashboard(ctx, tx, filtro);
      const { escritorioId } = escopo;
      const registros = tx.$with("registros").as(
        tx
          .select({
            id: atendimento.id,
            valorTotal: atendimento.valorTotal,
            agendaId: sql<bigint>`${agenda.id}`
              .mapWith(agenda.id)
              .as("agenda_id"),
            agendaCor: sql<string | null>`${agenda.cor}`.as("agenda_cor"),
            agendaNome: sql<string>`${agenda.nome}`.as("agenda_nome"),
            faixa: faixaDashboard(atendimento.dtInicio, escopo),
          })
          .from(atendimento)
          .innerJoin(
            agendamento,
            and(
              eq(agendamento.escritorioId, escritorioId),
              eq(agendamento.id, atendimento.agendamentoId),
            ),
          )
          .innerJoin(agenda, agendaDoAgendamento(escritorioId))
          .innerJoin(estadoAgenda, estadoDoAgendamento(escritorioId))
          .where(
            and(
              eq(atendimento.escritorioId, escritorioId),
              escopoDosAgendamentos(escopo),
              periodoDashboard(atendimento.dtInicio, escopo),
            ),
          ),
      );
      const porAgenda = sum(registros.valorTotal);
      const porProcedimento = sum(atendimentoProcedimento.valorTotal);
      const [agendas, procedimentos, porMes] = await Promise.all([
        tx
          .with(registros)
          .select({
            id: registros.agendaId,
            cor: registros.agendaCor,
            nome: registros.agendaNome,
            valor: porAgenda,
          })
          .from(registros)
          .groupBy(
            registros.agendaId,
            registros.agendaCor,
            registros.agendaNome,
          )
          .orderBy(asc(porAgenda), asc(registros.agendaNome)),
        tx
          .with(registros)
          .select({ nome: procedimento.nome, valor: porProcedimento })
          .from(registros)
          .innerJoin(
            atendimentoProcedimento,
            and(
              eq(atendimentoProcedimento.escritorioId, escritorioId),
              eq(atendimentoProcedimento.atendimentoId, registros.id),
            ),
          )
          .innerJoin(
            procedimento,
            and(
              eq(procedimento.escritorioId, escritorioId),
              eq(procedimento.id, atendimentoProcedimento.procedimentoId),
            ),
          )
          .groupBy(procedimento.nome)
          .orderBy(desc(porProcedimento), asc(procedimento.nome)),
        tx
          .with(registros)
          .select({ faixa: registros.faixa, quantidade: count() })
          .from(registros)
          .groupBy(registros.faixa)
          .orderBy(asc(registros.faixa)),
      ]);
      return formatarDashboard(escopo, agendas, procedimentos, porMes);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
