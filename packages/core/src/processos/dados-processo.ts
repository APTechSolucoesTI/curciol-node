import type { Banco } from "@curciol/db";
import { escritorio, processo } from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq } from "drizzle-orm";
import type { Contexto } from "../contexto.ts";

export type TxProcessual = Parameters<Parameters<Banco["transaction"]>[0]>[0];
export type ConsultaProcessual = Banco | TxProcessual;
export type Processo = typeof processo.$inferSelect;
export type ClassificacaoProcesso = Pick<
  Processo,
  "tipoProcessoId" | "envolvimentoId" | "areaId" | "assuntoId"
>;

type Contrato = Omit<ClassificacaoProcesso, "tipoProcessoId"> & {
  id: bigint;
  numero: string;
  objeto: string | null;
  tipoProcessoId: bigint | null;
};

// PENDENCIA PEND-038: a fase 08 liga as consultas às tabelas de contrato.
export type ContratosProcessuais = {
  buscar(
    tx: TxProcessual,
    escritorioId: bigint,
    contratoId: bigint,
  ): Promise<Contrato | null>;
  listarIds(
    tx: TxProcessual,
    escritorioId: bigint,
    processoId: bigint,
  ): Promise<bigint[]>;
  substituir(
    tx: TxProcessual,
    escritorioId: bigint,
    processoId: bigint,
    contratosIds: bigint[],
  ): Promise<void>;
  propagar(
    tx: TxProcessual,
    escritorioId: bigint,
    processoId: bigint,
    dados: ClassificacaoProcesso,
  ): Promise<void>;
  processosDoCliente(
    tx: ConsultaProcessual,
    escritorioId: bigint,
    clienteId: bigint,
  ): Promise<bigint[]>;
  processoDoContrato(
    tx: TxProcessual,
    escritorioId: bigint,
    contratoId: bigint,
  ): Promise<bigint | null>;
};

export function filtroProcesso(escritorioId: bigint, id: bigint) {
  return and(eq(processo.escritorioId, escritorioId), eq(processo.id, id));
}

export async function lerProcesso(
  db: ConsultaProcessual,
  escritorioId: bigint,
  id: bigint,
) {
  const [registro] = await db
    .select()
    .from(processo)
    .where(filtroProcesso(escritorioId, id));
  if (!registro)
    throw new ErroNegocio(
      "processo_nao_encontrado",
      "Processo não encontrado.",
      404,
    );
  return registro;
}

export async function transacaoProcessual<T>(
  ctx: Contexto,
  executar: (tx: TxProcessual, escritorioId: bigint) => Promise<T>,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    await bloquearEscritorioProcessual(tx, escritorioId);
    return executar(tx, escritorioId);
  });
}

export async function bloquearEscritorioProcessual(
  tx: TxProcessual,
  escritorioId: bigint,
) {
  // Serializa alterações concorrentes do mesmo escritório na família e nas vinculações.
  await tx
    .select({ id: escritorio.id })
    .from(escritorio)
    .where(eq(escritorio.id, escritorioId))
    .for("no key update");
}
