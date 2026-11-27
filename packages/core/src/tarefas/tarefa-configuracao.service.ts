import { escritorio, tarefaStatus } from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq, isNull } from "drizzle-orm";
import { exigir } from "../autorizacao.ts";
import type { Contexto } from "../contexto.ts";

type DadosStatus = Pick<
  typeof tarefaStatus.$inferSelect,
  "nome" | "kanban" | "cor" | "inicial" | "fim" | "cancelado"
> & {
  id?: bigint;
};

export async function salvarStatusTarefa(
  ctx: Contexto,
  { id, nome, kanban, cor, inicial, fim, cancelado }: DadosStatus,
) {
  exigir(ctx, "tarefas-configuracao:editar");
  const escritorioId = BigInt(ctx.escritorioId);
  const autor = BigInt(ctx.usuario.id);
  nome = nome.trim();
  if (
    !nome ||
    nome.length > 255 ||
    !/^#[\da-fA-F]{6}$/.test(cor) ||
    !Number.isInteger(kanban) ||
    kanban < 1 ||
    kanban > 2000 ||
    (inicial && fim) ||
    (cancelado && !fim)
  )
    throw new ErroNegocio(
      "tarefa_status_invalido",
      "Informe uma configuração de status válida.",
      422,
    );

  const dados = { nome, kanban, cor, inicial, fim, cancelado };
  return ctx.db.transaction(async (tx) => {
    const [unidade] = await tx
      .select({ id: escritorio.id })
      .from(escritorio)
      .where(
        and(eq(escritorio.id, escritorioId), isNull(escritorio.excluidoEm)),
      )
      .for("update");
    if (!unidade)
      throw new ErroNegocio(
        "escritorio_nao_encontrado",
        "Escritório não encontrado.",
        404,
      );
    const status = await tx
      .select()
      .from(tarefaStatus)
      .where(eq(tarefaStatus.escritorioId, escritorioId));
    if (id !== undefined && !status.some((item) => item.id === id))
      throw new ErroNegocio("tarefa_status_invalido", "Status inválido.", 404);
    const colunas = [...status.filter((item) => item.id !== id), dados];
    const iniciais = colunas.filter((item) => item.inicial);
    const cancelados = colunas.filter((item) => item.cancelado);
    const primeira = Math.min(...colunas.map((item) => item.kanban));
    const ultimaAberta = Math.max(
      ...colunas.filter((item) => !item.fim).map((item) => item.kanban),
    );
    if (
      iniciais.length > 1 ||
      iniciais.some((item) => item.kanban !== primeira) ||
      cancelados.length > 1 ||
      colunas.some(
        (item) => item.fim && !item.cancelado && item.kanban <= ultimaAberta,
      )
    )
      throw new ErroNegocio(
        "tarefa_ordem_status_invalida",
        "Escolha o status inicial entre as primeiras colunas e posicione os status de conclusão depois das colunas abertas.",
        422,
      );

    if (id === undefined) {
      const [item] = await tx
        .insert(tarefaStatus)
        .values({
          ...dados,
          escritorioId,
          criadoEm: ctx.agora,
          criadoPor: autor,
        })
        .returning();
      return item;
    }
    const [item] = await tx
      .update(tarefaStatus)
      .set({ ...dados, atualizadoEm: ctx.agora, atualizadoPor: autor })
      .where(
        and(
          eq(tarefaStatus.escritorioId, escritorioId),
          eq(tarefaStatus.id, id),
        ),
      )
      .returning();
    return item;
  });
}
