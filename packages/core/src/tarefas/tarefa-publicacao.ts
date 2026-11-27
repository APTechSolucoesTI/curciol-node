import { tarefa } from "@curciol/db/schema";
import { and, asc, eq, exists, inArray, type SQLWrapper } from "drizzle-orm";
import type { Banco } from "@curciol/db";
import type { TarefasDaPublicacao } from "../processos/prazo.service.ts";
import { tarefasDoEscritorio } from "./tarefa-dados.ts";

const filtroPublicacao = (escritorioId: bigint, publicacaoId: bigint) =>
  and(tarefasDoEscritorio(escritorioId), eq(tarefa.publicacaoId, publicacaoId));

export function existeTarefaDaPublicacao(
  db: Banco,
  escritorioId: bigint,
  publicacaoId: SQLWrapper,
) {
  return exists(
    db
      .select({ id: tarefa.id })
      .from(tarefa)
      .where(
        and(
          tarefasDoEscritorio(escritorioId),
          eq(tarefa.publicacaoId, publicacaoId),
        ),
      ),
  );
}

export const tarefasDaPublicacao: TarefasDaPublicacao = {
  async listar(tx, escritorioId, publicacaoId) {
    return tx
      .select({
        id: tarefa.id,
        titulo: tarefa.titulo,
        prazo: tarefa.prazoEntrega,
      })
      .from(tarefa)
      .where(filtroPublicacao(escritorioId, publicacaoId))
      .orderBy(asc(tarefa.id));
  },
  async atualizarPrazo(tx, escritorioId, publicacaoId, ids, prazo) {
    await tx
      .update(tarefa)
      .set({ prazoEntrega: prazo })
      .where(
        and(
          filtroPublicacao(escritorioId, publicacaoId),
          inArray(tarefa.id, ids),
        ),
      );
  },
};
