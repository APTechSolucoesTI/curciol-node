import type { Banco } from "@curciol/db";
import {
  escritorio,
  processo,
  publicacaoEtapa,
  tipoProcesso,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Contexto } from "../contexto.ts";

export type TxProcessual = Parameters<Parameters<Banco["transaction"]>[0]>[0];
export type ConsultaProcessual = Banco | TxProcessual;
export type Processo = typeof processo.$inferSelect;
export type ContextoRegistroProcessual = Pick<
  Contexto,
  "escritorioId" | "agora" | "requestId"
> & {
  usuario: Contexto["usuario"] | null;
};

export function autorProcessual(ctx: ContextoRegistroProcessual) {
  return ctx.usuario === null ? null : BigInt(ctx.usuario.id);
}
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
  ctx: Pick<Contexto, "db" | "escritorioId">,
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

export async function etapasDaTrilha(
  db: ConsultaProcessual,
  escritorioId: bigint,
  tipoId: bigint,
  soPadrao: boolean,
) {
  const [tipo] = await db
    .select({ codigo: tipoProcesso.codigo })
    .from(tipoProcesso)
    .where(
      and(
        eq(tipoProcesso.escritorioId, escritorioId),
        eq(tipoProcesso.id, tipoId),
        isNull(tipoProcesso.excluidoEm),
      ),
    );
  if (!tipo)
    throw new ErroNegocio(
      "tipo_processo_nao_encontrado",
      "Tipo de processo não encontrado.",
      404,
    );
  return db
    .select()
    .from(publicacaoEtapa)
    .where(
      and(
        eq(publicacaoEtapa.escritorioId, escritorioId),
        isNull(publicacaoEtapa.excluidoEm),
        eq(
          tipo.codigo === "JUDICIAL"
            ? publicacaoEtapa.judicial
            : publicacaoEtapa.extrajudicial,
          true,
        ),
        soPadrao ? eq(publicacaoEtapa.padraoPreProcesso, true) : undefined,
      ),
    )
    .orderBy(asc(publicacaoEtapa.ordemPrioridade), asc(publicacaoEtapa.id));
}
