import {
  andamento,
  processoPublicacoes,
  tipoAndamento,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq, isNull } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import {
  autorProcessual,
  etapasDaTrilha,
  lerProcesso,
  transacaoProcessual,
  type ContextoRegistroProcessual,
  type TxProcessual,
} from "./dados-processo.ts";

type Andamento = typeof andamento.$inferSelect;
type EntradaAndamento = Pick<
  Andamento,
  | "processoId"
  | "tipoAndamentoId"
  | "titulo"
  | "dataAndamento"
  | "publicacaoEtapaId"
  | "texto"
  | "etapaVerificada"
> & { id?: bigint };

export async function atualizarEventoDoAndamento(
  tx: TxProcessual,
  ctx: ContextoRegistroProcessual,
  item: Andamento,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  if (item.escritorioId !== escritorioId) return;
  if (item.publicacaoEtapaId === null) {
    await tx
      .delete(processoPublicacoes)
      .where(
        and(
          eq(processoPublicacoes.escritorioId, escritorioId),
          eq(processoPublicacoes.andamentoId, item.id),
        ),
      );
    return;
  }
  const campos = {
    processoId: item.processoId,
    publicacaoEtapaId: item.publicacaoEtapaId,
    dateLog: item.dataAndamento,
  };
  await tx
    .insert(processoPublicacoes)
    .values({
      ...campos,
      escritorioId,
      andamentoId: item.id,
      criadoEm: ctx.agora,
      criadoPor: autorProcessual(ctx),
    })
    .onConflictDoUpdate({
      target: [
        processoPublicacoes.escritorioId,
        processoPublicacoes.andamentoId,
      ],
      set: campos,
    });
}

export function salvarAndamento(ctx: Contexto, entrada: EntradaAndamento) {
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    const { id, ...campos } = entrada;
    const processo = await lerProcesso(tx, escritorioId, campos.processoId);
    const titulo = campos.titulo.trim();
    if (!titulo)
      throw new ErroNegocio(
        "andamento_sem_titulo",
        "Informe o título do andamento.",
        422,
      );
    const [tipo] = await tx
      .select({ id: tipoAndamento.id })
      .from(tipoAndamento)
      .where(
        and(
          eq(tipoAndamento.escritorioId, escritorioId),
          eq(tipoAndamento.id, campos.tipoAndamentoId),
          isNull(tipoAndamento.excluidoEm),
        ),
      );
    if (!tipo)
      throw new ErroNegocio(
        "tipo_andamento_nao_encontrado",
        "Tipo de andamento não encontrado.",
        404,
      );
    if (campos.publicacaoEtapaId !== null) {
      const etapas = await etapasDaTrilha(
        tx,
        escritorioId,
        processo.tipoProcessoId,
        false,
      );
      if (!etapas.some((etapa) => etapa.id === campos.publicacaoEtapaId)) {
        throw new ErroNegocio(
          "etapa_nao_encontrada",
          "Etapa não encontrada para o tipo de processo.",
          404,
        );
      }
    }
    const base = { ...campos, titulo };
    let anterior: Andamento | undefined;
    let item: Andamento;
    if (id === undefined) {
      [item] = await tx
        .insert(andamento)
        .values({
          ...base,
          escritorioId,
          criadoEm: ctx.agora,
          criadoPor: autorProcessual(ctx),
        })
        .returning();
    } else {
      const filtro = and(
        eq(andamento.escritorioId, escritorioId),
        eq(andamento.id, id),
        eq(andamento.processoId, processo.id),
      );
      [anterior] = await tx.select().from(andamento).where(filtro);
      if (!anterior)
        throw new ErroNegocio(
          "andamento_nao_encontrado",
          "Andamento não encontrado.",
          404,
        );
      [item] = await tx
        .update(andamento)
        .set({
          ...base,
          atualizadoEm: ctx.agora,
          atualizadoPor: autorProcessual(ctx),
        })
        .where(filtro)
        .returning();
    }
    await atualizarEventoDoAndamento(tx, ctx, item);
    await registrarAuditoria(tx, ctx, {
      entidade: "andamento",
      entidadeId: item.id,
      acao: anterior ? "alterar" : "criar",
      antes: anterior,
      depois: item,
    });
    return item;
  });
}
