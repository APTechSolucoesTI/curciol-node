import {
  escritorio,
  tarefaStatus,
  tarefaConfiguracao,
  tarefaUsuarioMaster,
  usuario,
  usuarioEscritorio,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { exigir, temPermissao } from "../autorizacao.ts";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import { lerConfiguracaoTarefas } from "./tarefa-dados.ts";

const configuracao = "configuracoes-tarefas-configuracao";
const status = "configuracoes-tarefas-status-de-tarefas";
const mestre = configuracao + ":gerenciar-masters";

export async function opcoesTarefa(ctx: Contexto) {
  const programas = [
    "tarefas",
    "tarefas-kanban",
    "tarefas-gantt",
    configuracao,
    status,
  ];
  if (!programas.some((programa) => temPermissao(ctx, programa + ":ver")))
    exigir(ctx, "tarefas:ver");
  const escritorioId = BigInt(ctx.escritorioId);
  const { db } = ctx;
  const [colunas, destinatarios, preferencias] = await Promise.all([
    db
      .select()
      .from(tarefaStatus)
      .where(eq(tarefaStatus.escritorioId, escritorioId))
      .orderBy(asc(tarefaStatus.kanban), asc(tarefaStatus.id)),
    db
      .select({ id: usuario.id, nome: usuario.nome })
      .from(usuarioEscritorio)
      .innerJoin(usuario, eq(usuario.id, usuarioEscritorio.usuarioId))
      .where(
        and(
          eq(usuarioEscritorio.escritorioId, escritorioId),
          eq(usuario.ativo, true),
        ),
      )
      .orderBy(asc(usuario.nome), asc(usuario.id)),
    lerConfiguracaoTarefas(db, escritorioId),
  ]);
  return {
    colunas,
    destinatarios,
    temDtvalidacao: preferencias?.temDtvalidacao ?? false,
    dtvalidacaoObrigatoria: preferencias?.dtvalidacaoObrigatoria ?? false,
  };
}

export async function consultarConfiguracaoTarefas(ctx: Contexto) {
  exigir(ctx, configuracao + ":ver");
  const [opcoes, masters] = await Promise.all([
    opcoesTarefa(ctx),
    ctx.db
      .select({ id: tarefaUsuarioMaster.usuarioMasterId })
      .from(tarefaUsuarioMaster)
      .where(eq(tarefaUsuarioMaster.escritorioId, BigInt(ctx.escritorioId))),
  ]);
  return { ...opcoes, masterIds: masters.map(({ id }) => id) };
}

export async function salvarConfiguracaoTarefas(
  ctx: Contexto,
  entrada: {
    temDtvalidacao: boolean;
    dtvalidacaoObrigatoria: boolean;
    masterIds?: bigint[];
  },
) {
  exigir(ctx, configuracao + ":editar");
  if (entrada.masterIds) exigir(ctx, mestre);
  const escritorioId = BigInt(ctx.escritorioId);
  const autor = BigInt(ctx.usuario.id);
  const dados = {
    temDtvalidacao: entrada.temDtvalidacao,
    dtvalidacaoObrigatoria:
      entrada.temDtvalidacao && entrada.dtvalidacaoObrigatoria,
  };
  return ctx.db.transaction(async (tx) => {
    const [item] = await tx
      .insert(tarefaConfiguracao)
      .values({
        ...dados,
        escritorioId,
        criadoEm: ctx.agora,
        criadoPor: autor,
      })
      .onConflictDoUpdate({
        target: tarefaConfiguracao.escritorioId,
        set: { ...dados, atualizadoEm: ctx.agora, atualizadoPor: autor },
      })
      .returning();
    if (entrada.masterIds) {
      const ids = [...new Set(entrada.masterIds)];
      const validos = ids.length
        ? await tx
            .select({ id: usuario.id })
            .from(usuarioEscritorio)
            .innerJoin(usuario, eq(usuario.id, usuarioEscritorio.usuarioId))
            .where(
              and(
                eq(usuarioEscritorio.escritorioId, escritorioId),
                inArray(usuario.id, ids),
                eq(usuario.ativo, true),
              ),
            )
        : [];
      if (validos.length !== ids.length)
        throw new ErroNegocio(
          "tarefa_master_nao_encontrado",
          "Usuário líder não encontrado.",
          404,
        );
      const anteriores = await tx
        .delete(tarefaUsuarioMaster)
        .where(eq(tarefaUsuarioMaster.escritorioId, escritorioId))
        .returning({ id: tarefaUsuarioMaster.usuarioMasterId });
      if (ids.length)
        await tx.insert(tarefaUsuarioMaster).values(
          ids.map((usuarioMasterId) => ({
            escritorioId,
            tarefaConfiguracaoId: item.id,
            usuarioMasterId,
            criadoEm: ctx.agora,
            criadoPor: autor,
          })),
        );
      await registrarAuditoria(tx, ctx, {
        entidade: "tarefa_usuario_master",
        entidadeId: item.id,
        acao: "alterar",
        antes: { usuarioIds: anteriores.map(({ id }) => String(id)) },
        depois: { usuarioIds: ids.map(String) },
      });
    }
    return item;
  });
}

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
  exigir(ctx, status + (id === undefined ? ":criar" : ":editar"));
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
