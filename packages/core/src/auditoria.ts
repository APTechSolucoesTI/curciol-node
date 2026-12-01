import { auditoria, escritorio, logAcesso, sessao } from "@curciol/db/schema";
import { TZ } from "@curciol/shared/datas";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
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

export async function expurgarLogs(db: Contexto["db"], agora: Date) {
  const instante = agora.toISOString();
  const limiteAcesso = sql`((${instante}::timestamptz at time zone ${TZ}) - interval '12 months') at time zone ${TZ}`;
  const limiteAlteracoes = sql`((${instante}::timestamptz at time zone ${TZ}) - interval '5 years') at time zone ${TZ}`;
  const escritorios = await db.select({ id: escritorio.id }).from(escritorio);
  let acessos = 0;
  let alteracoes = 0;
  for (const { id } of escritorios) {
    const removidos = await db.transaction(async (tx) => {
      const acessoExpirado = and(
        eq(logAcesso.escritorioId, id),
        lt(logAcesso.loginEm, limiteAcesso),
      );
      await tx
        .update(sessao)
        .set({ logAcessoId: null })
        .where(
          inArray(
            sessao.logAcessoId,
            tx
              .select({ id: logAcesso.id })
              .from(logAcesso)
              .where(acessoExpirado),
          ),
        );
      const acessos = await tx.delete(logAcesso).where(acessoExpirado);
      const alteracoes = await tx
        .delete(auditoria)
        .where(
          and(
            eq(auditoria.escritorioId, id),
            lt(auditoria.criadoEm, limiteAlteracoes),
          ),
        );
      return { acessos: acessos.count, alteracoes: alteracoes.count };
    });
    acessos += removidos.acessos;
    alteracoes += removidos.alteracoes;
  }
  return { acessos, alteracoes };
}
