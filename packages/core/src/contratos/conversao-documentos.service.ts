import { setTimeout as aguardar } from "node:timers/promises";
import type { Banco } from "@curciol/db";
import { conversaoDocumento, escritorio } from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, asc, eq, exists, gte, isNull, lt } from "drizzle-orm";
import { MAX_ARQUIVO } from "../arquivos/limites.ts";
import type { Contexto } from "../contexto.ts";

type Solicitante = Pick<Contexto, "db" | "escritorioId"> & {
  usuario: Pick<Contexto["usuario"], "id">;
};
type Conversor = (docx: Buffer) => Promise<Buffer>;
const validade = 60 * 60_000;

export async function enfileirarConversaoPdf(
  ctx: Solicitante,
  docx: Buffer,
): Promise<bigint> {
  if (!docx.length || docx.length > MAX_ARQUIVO)
    throw new ErroNegocio(
      "tamanho_docx_invalido",
      "O tamanho do documento está fora do limite.",
      422,
    );
  const solicitanteId = BigInt(ctx.usuario.id);
  const [pedido] = await ctx.db
    .insert(conversaoDocumento)
    .values({
      escritorioId: BigInt(ctx.escritorioId),
      solicitanteId,
      entrada: docx,
      criadoPor: solicitanteId,
    })
    .returning({ id: conversaoDocumento.id });
  return pedido.id;
}

export async function esperarConversaoPdf(
  ctx: Solicitante,
  id: bigint,
  signal?: AbortSignal,
): Promise<Buffer> {
  const filtro = and(
    eq(conversaoDocumento.escritorioId, BigInt(ctx.escritorioId)),
    eq(conversaoDocumento.solicitanteId, BigInt(ctx.usuario.id)),
    eq(conversaoDocumento.id, id),
  );
  for (;;) {
    signal?.throwIfAborted();
    const [pedido] = await ctx.db
      .select({
        estado: conversaoDocumento.estado,
        pdf: conversaoDocumento.pdf,
      })
      .from(conversaoDocumento)
      .where(
        and(
          filtro,
          gte(conversaoDocumento.criadoEm, new Date(Date.now() - validade)),
        ),
      );
    if (!pedido)
      throw new ErroNegocio(
        "conversao_nao_encontrada",
        "Conversão não encontrada.",
        404,
      );
    if (pedido.pdf) return pedido.pdf;
    if (pedido.estado === "falhou")
      throw new ErroNegocio(
        "conversao_pdf_falhou",
        "Não foi possível converter o documento em PDF.",
        422,
      );
    await aguardar(500, undefined, { signal });
  }
}

export async function converterDocxNoWorker(
  ctx: Solicitante,
  docx: Buffer,
  signal?: AbortSignal,
): Promise<Buffer> {
  signal?.throwIfAborted();
  return esperarConversaoPdf(
    ctx,
    await enfileirarConversaoPdf(ctx, docx),
    signal,
  );
}

export async function processarConversaoPdf(
  db: Banco,
  converter: Conversor,
  agora = new Date(),
): Promise<string | null> {
  const pendente = and(
    eq(conversaoDocumento.estado, "pendente"),
    gte(conversaoDocumento.criadoEm, new Date(agora.getTime() - validade)),
  );
  return db.transaction(async (tx) => {
    const [pedido] = await tx
      .select({
        id: conversaoDocumento.id,
        escritorioId: escritorio.id,
        entrada: conversaoDocumento.entrada,
      })
      .from(escritorio)
      .innerJoin(
        conversaoDocumento,
        and(eq(conversaoDocumento.escritorioId, escritorio.id), pendente),
      )
      .where(isNull(escritorio.excluidoEm))
      .orderBy(asc(conversaoDocumento.criadoEm), asc(conversaoDocumento.id))
      .limit(1)
      .for("update", { of: conversaoDocumento, skipLocked: true });
    if (!pedido?.entrada) return null;
    let pdf: Buffer | null;
    try {
      const resultado = await converter(pedido.entrada);
      pdf =
        resultado.length > 0 && resultado.length <= MAX_ARQUIVO
          ? resultado
          : null;
    } catch {
      pdf = null;
    }
    await tx
      .update(conversaoDocumento)
      .set({
        entrada: null,
        pdf,
        estado: pdf ? "pronto" : "falhou",
        atualizadoEm: new Date(),
      })
      .where(
        and(
          eq(conversaoDocumento.escritorioId, pedido.escritorioId),
          eq(conversaoDocumento.id, pedido.id),
        ),
      );
    return pdf
      ? "Documento convertido em PDF."
      : "O documento não pôde ser convertido.";
  });
}

export async function expurgarConversoesPdf(
  db: Banco,
  agora: Date,
): Promise<void> {
  const antigas = lt(
    conversaoDocumento.criadoEm,
    new Date(agora.getTime() - validade),
  );
  const unidades = await db
    .select({ id: escritorio.id })
    .from(escritorio)
    .where(
      exists(
        db
          .select({ id: conversaoDocumento.id })
          .from(conversaoDocumento)
          .where(
            and(eq(conversaoDocumento.escritorioId, escritorio.id), antigas),
          ),
      ),
    );
  for (const unidade of unidades) {
    await db
      .delete(conversaoDocumento)
      .where(and(eq(conversaoDocumento.escritorioId, unidade.id), antigas));
  }
}
