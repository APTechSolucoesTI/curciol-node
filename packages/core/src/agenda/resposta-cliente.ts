import type { Banco } from "@curciol/db";
import {
  agendamento,
  estadoAgenda,
  estadoAgendamento,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq, isNull } from "drizzle-orm";
import { criarDoAgendamento } from "../atendimento/ciclo.service.ts";
import { registrarAuditoria } from "../auditoria.ts";
import type { ContextoPublico } from "../contexto.ts";

type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];
type Reserva = typeof agendamento.$inferSelect;

export async function gravarRespostaDoCliente(
  tx: Transacao,
  ctx: ContextoPublico,
  reserva: Reserva,
  acao: "confirmar" | "cancelar",
  canal: "EMAIL" | "WHATSAPP",
  observacao: string,
) {
  const { escritorioId, id } = reserva;
  const estado = acao === "confirmar" ? "confirmado" : "cancelado";
  const [destino] = await tx
    .select({ id: estadoAgenda.id })
    .from(estadoAgenda)
    .where(
      and(
        eq(estadoAgenda.escritorioId, escritorioId),
        eq(estadoAgenda.codigo, estado),
        isNull(estadoAgenda.excluidoEm),
      ),
    );
  if (!destino)
    throw new ErroNegocio(
      "estado_agenda_indisponivel",
      "Estado do agendamento indisponível.",
      409,
    );
  const autor = { ...ctx, escritorioId, usuario: null };
  const [atual] = await tx
    .update(agendamento)
    .set({
      estadoAgendaId: destino.id,
      atualizadoEm: ctx.agora,
      atualizadoPor: null,
    })
    .where(
      and(eq(agendamento.escritorioId, escritorioId), eq(agendamento.id, id)),
    )
    .returning();
  await tx.insert(estadoAgendamento).values({
    escritorioId,
    agendamentoId: id,
    estadoAgendaId: destino.id,
    atribuidoEm: ctx.agora,
    evento: (acao === "confirmar" ? "CONFIRMADO_" : "CANCELADO_") + canal,
    observacao,
  });
  await registrarAuditoria(tx, autor, {
    entidade: "agendamento",
    entidadeId: id,
    acao: "alterar",
    antes: reserva,
    depois: atual,
  });
  if (acao === "confirmar") await criarDoAgendamento(tx, autor, atual);
  return estado;
}
