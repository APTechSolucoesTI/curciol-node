import { publicacao } from "@curciol/db/schema";
import { dataISOEmSP, somarDiasEmSP } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq, sql } from "drizzle-orm";
import { autorProcessual, transacaoProcessual } from "./dados-processo.ts";
import type { ContextoPublicacoes } from "./publicacao.service.ts";
import {
  lerPublicacao,
  registrarMovimentacaoPublicacao,
} from "./publicacao-vinculo.service.ts";
import type { TarefasDaPublicacao } from "./prazo.service.ts";
import { existeTarefaDaPublicacao } from "../tarefas/tarefa-publicacao.ts";

type Publicacao = typeof publicacao.$inferSelect;

export function statusPublicacao(
  item: Pick<Publicacao, "dataEntrega" | "prazo" | "confirmaPrazo">,
  hoje: string,
  tarefas: number,
) {
  if (item.dataEntrega)
    return { status: "Tarefa concluída", alerta: null } as const;
  if (!item.prazo && tarefas > 0) return { status: "Em andamento", alerta: null } as const;
  if (!item.prazo)
    return {
      status: item.confirmaPrazo ? "Sem prazo" : "Não tratado",
      alerta: null,
    } as const;
  const limite = dataISOEmSP(somarDiasEmSP(hoje, 5));
  const alerta =
    item.prazo < hoje
      ? "Prazo expirado"
      : item.prazo <= limite
        ? "Prazo a expirar"
        : null;
  return {
    status: tarefas > 0 ? "Em andamento" : "Adicionar tarefa",
    alerta,
  } as const;
}

export async function contarPublicacoes(ctx: ContextoPublicacoes) {
  const hoje = dataISOEmSP(ctx.agora);
  const limite = dataISOEmSP(somarDiasEmSP(hoje, 5));
  const esc = BigInt(ctx.escritorioId);
  const comTarefa = existeTarefaDaPublicacao(ctx.db, esc, publicacao.id);
  const [resumo] = await ctx.db
    .select({
      naoTratado:
        sql<number>`count(*) filter (where ${publicacao.prazo} is null and not ${publicacao.confirmaPrazo} and ${publicacao.dataEntrega} is null and not ${comTarefa})`.mapWith(
          Number,
        ),
      expirados:
        sql<number>`count(*) filter (where ${publicacao.dataEntrega} is null and ${publicacao.prazo} < ${hoje})`.mapWith(
          Number,
        ),
      aExpirar:
        sql<number>`count(*) filter (where ${publicacao.dataEntrega} is null and ${publicacao.prazo} between ${hoje} and ${limite})`.mapWith(
          Number,
        ),
    })
    .from(publicacao)
    .where(eq(publicacao.escritorioId, esc));
  return resumo;
}

function atualizarSituacao(
  ctx: ContextoPublicacoes,
  id: bigint,
  acao: "confirmar" | "remover" | "verificar",
  tarefas: number | TarefasDaPublicacao = 0,
) {
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    const atual = await lerPublicacao(tx, escritorioId, id, acao === "remover");
    if (acao === "remover" &&
        (typeof tarefas === "number" ? tarefas : (await tarefas.listar(tx, escritorioId, id)).length) > 0)
      throw new ErroNegocio(
        "publicacao_possui_tarefa",
        "Remova a tarefa vinculada antes de remover o prazo.",
        409,
      );
    const ctxRegistro = { ...ctx, usuario: ctx.usuario ?? null };
    const campos =
      acao === "verificar"
        ? { etapaVerificada: !atual.etapaVerificada }
        : acao === "confirmar"
          ? { confirmaPrazo: true }
          : { confirmaPrazo: false, prazo: null };
    const [item] = await tx
      .update(publicacao)
      .set({
        ...campos,
        atualizadoEm: ctx.agora,
        atualizadoPor: autorProcessual(ctxRegistro),
      })
      .where(
        and(eq(publicacao.escritorioId, escritorioId), eq(publicacao.id, id)),
      )
      .returning();
    if (acao !== "verificar")
      await registrarMovimentacaoPublicacao(
        tx,
        ctxRegistro,
        id,
        item.processoId,
        acao === "confirmar" ? "Prazo confirmado." : "Prazo removido.",
      );
    return item;
  });
}

export const confirmarSemPrazo = (ctx: ContextoPublicacoes, id: bigint) =>
  atualizarSituacao(ctx, id, "confirmar");
export const removerPrazo = (
  ctx: ContextoPublicacoes,
  id: bigint,
  tarefas: number | TarefasDaPublicacao,
) => atualizarSituacao(ctx, id, "remover", tarefas);
export const alternarEtapaVerificada = (ctx: ContextoPublicacoes, id: bigint) =>
  atualizarSituacao(ctx, id, "verificar");

export function prepararTarefaDaPublicacao(
  item: Pick<Publicacao, "id" | "numeroProcesso" | "prazo">,
) {
  return {
    publicacaoId: item.id,
    titulo: item.numeroProcesso ?? "",
    prazo: item.prazo,
  };
}
