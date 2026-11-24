import { auditoria } from "@curciol/db/schema";
import type { Contexto } from "./contexto.ts";
import { redigirDados } from "./log.ts";

type Transacao = Parameters<Parameters<Contexto["db"]["transaction"]>[0]>[0];

type Evento = {
  entidade: string;
  entidadeId: string | number | bigint;
  acao: typeof auditoria.$inferInsert.acao;
  antes?: unknown;
  depois?: unknown;
};

export async function registrarAuditoria(
  tx: Transacao,
  ctx: Pick<Contexto, "requestId" | "agora"> & {
    escritorioId: number | bigint;
    usuario: Contexto["usuario"] | null;
  },
  evento: Evento,
): Promise<void> {
  await tx.insert(auditoria).values({
    escritorioId: BigInt(ctx.escritorioId),
    usuarioId: ctx.usuario ? BigInt(ctx.usuario.id) : null,
    requestId: ctx.requestId,
    criadoEm: ctx.agora,
    entidade: evento.entidade,
    entidadeId: String(evento.entidadeId),
    acao: evento.acao,
    antes: redigirDados(evento.antes),
    depois: redigirDados(evento.depois),
  });
}
