import { atendimentoContrato } from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import type { ContratosProcessuais } from "../processos/dados-processo.ts";
import { criarPreProcessoNaTransacao } from "../processos/pre-processo.service.ts";
import { editarFicha } from "./atendimento.service.ts";
import type { TxAtendimento } from "./ciclo.service.ts";

// PENDENCIA PEND-038: a fase 08 fornece o catálogo de contratos.
export type ContratosAtendimento = {
  existe(
    tx: TxAtendimento,
    dados: { escritorioId: bigint; clienteId: bigint; contratoId: bigint },
  ): Promise<boolean>;
  criarPreProcesso(
    tx: TxAtendimento,
    ctx: Contexto,
    contratoId: bigint,
  ): Promise<{ id: bigint }>;
};

export function contratosParaAtendimento(
  existe: ContratosAtendimento["existe"],
  contratos: ContratosProcessuais,
): ContratosAtendimento {
  return {
    existe,
    criarPreProcesso: (tx, ctx, contratoId) =>
      criarPreProcessoNaTransacao(tx, ctx, contratoId, contratos),
  };
}

function filtroVinculo(
  escritorioId: bigint,
  atendimentoId: bigint,
  contratoId: bigint,
) {
  return and(
    eq(atendimentoContrato.escritorioId, escritorioId),
    eq(atendimentoContrato.atendimentoId, atendimentoId),
    eq(atendimentoContrato.contratoId, contratoId),
  );
}

export async function vincularContratoAtendimento(
  ctx: Contexto,
  id: bigint,
  contratoId: bigint,
  porta: Pick<ContratosAtendimento, "existe">,
) {
  return editarFicha(ctx, id, async (tx, { escritorioId, clienteId }) => {
    if (!(await porta.existe(tx, { escritorioId, clienteId, contratoId })))
      throw new ErroNegocio(
        "contrato_nao_encontrado",
        "Contrato não encontrado para este cliente.",
        404,
      );
    const [atual] = await tx
      .select()
      .from(atendimentoContrato)
      .where(filtroVinculo(escritorioId, id, contratoId));
    if (atual) return atual;
    const [novo] = await tx
      .insert(atendimentoContrato)
      .values({
        escritorioId,
        atendimentoId: id,
        contratoId,
        criadoEm: ctx.agora,
        criadoPor: BigInt(ctx.usuario.id),
      })
      .returning();
    await registrarAuditoria(tx, ctx, {
      entidade: "atendimento_contrato",
      entidadeId: novo.id,
      acao: "criar",
      depois: novo,
    });
    return novo;
  });
}

export async function criarPreProcessoDoContrato(
  ctx: Contexto,
  id: bigint,
  contratoId: bigint,
  porta: ContratosAtendimento,
) {
  return editarFicha(ctx, id, async (tx, { escritorioId, clienteId }) => {
    const [vinculo] = await tx
      .select({ id: atendimentoContrato.id })
      .from(atendimentoContrato)
      .where(filtroVinculo(escritorioId, id, contratoId));
    if (
      !vinculo ||
      !(await porta.existe(tx, { escritorioId, clienteId, contratoId }))
    )
      throw new ErroNegocio(
        "contrato_nao_encontrado",
        "Contrato não encontrado para este atendimento.",
        404,
      );
    return porta.criarPreProcesso(tx, ctx, contratoId);
  });
}
