import { notificacao, usuario, usuarioEscritorio } from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, count, desc, eq, lte, sql } from "drizzle-orm";
import { contemTexto } from "../busca-textual.ts";
import type { Contexto } from "../contexto";

type Transacao = Parameters<Parameters<Contexto["db"]["transaction"]>[0]>[0];

type NovaNotificacao = {
  escritorioId: number;
  usuarioIds: (number | bigint)[];
  titulo: string;
  mensagem: string;
  link?: string;
  icone?: string;
  criadoEm?: Date;
  criadoPor?: bigint;
};

function linkInterno(link?: string | null): string | null {
  if (!link?.startsWith("/") || link.startsWith("//") || link.includes("\\"))
    return null;
  const origem = "http://curciol.local";
  const url = new URL(link, origem);
  return url.origin === origem ? url.pathname + url.search + url.hash : null;
}

export async function notificar(
  tx: Transacao,
  {
    escritorioId,
    usuarioIds,
    titulo,
    mensagem,
    link,
    icone,
    criadoEm = new Date(),
    criadoPor,
  }: NovaNotificacao,
): Promise<void> {
  const destinatarios = [...new Set(usuarioIds.map((id) => BigInt(id)))];
  if (!destinatarios.length) return;

  await tx.insert(notificacao).values(
    destinatarios.map((usuarioId) => ({
      escritorioId: BigInt(escritorioId),
      usuarioId,
      titulo,
      mensagem,
      link: linkInterno(link),
      icone,
      criadoEm,
      criadoPor,
    })),
  );
}

function doDestinatario(ctx: Contexto) {
  return and(
    eq(notificacao.escritorioId, BigInt(ctx.escritorioId)),
    eq(notificacao.usuarioId, BigInt(ctx.usuario.id)),
    lte(notificacao.criadoEm, ctx.agora),
  );
}

export async function consultarTopo(ctx: Contexto) {
  const linhas = await ctx.db
    .select({
      id: notificacao.id,
      titulo: notificacao.titulo,
      mensagem: notificacao.mensagem,
      link: notificacao.link,
      icone: notificacao.icone,
      criadoEm: notificacao.criadoEm,
      lidaEm: notificacao.lidaEm,
      naoLidas:
        sql<number>`count(*) filter (where ${notificacao.lidaEm} is null) over ()`.mapWith(
          Number,
        ),
    })
    .from(notificacao)
    .where(doDestinatario(ctx))
    .orderBy(desc(notificacao.criadoEm), desc(notificacao.id))
    .limit(20);

  return {
    notificacoes: {
      naoLidas: linhas[0]?.naoLidas ?? 0,
      itens: linhas.map(
        ({ id, criadoEm, lidaEm, titulo, mensagem, link, icone }) => ({
          id: id.toString(),
          titulo,
          mensagem,
          icone,
          link: linkInterno(link),
          criadoEm: criadoEm.toISOString(),
          lidaEm: lidaEm?.toISOString() ?? null,
        }),
      ),
    },
    apchat: 0,
    apmail: 0,
  };
}

export type TopoDados = Awaited<ReturnType<typeof consultarTopo>>;

export async function listarNotificacoes(
  ctx: Contexto,
  entrada: {
    titulo?: string;
    mensagem?: string;
    page: number;
    pageSize: number;
  },
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const filtro = and(
    doDestinatario(ctx),
    entrada.titulo
      ? contemTexto(notificacao.titulo, entrada.titulo)
      : undefined,
    entrada.mensagem
      ? contemTexto(notificacao.mensagem, entrada.mensagem)
      : undefined,
  );
  const [itens, [resumo]] = await Promise.all([
    ctx.db
      .select({
        id: notificacao.id,
        titulo: notificacao.titulo,
        mensagem: notificacao.mensagem,
        link: notificacao.link,
        criadoEm: notificacao.criadoEm,
        lidaEm: notificacao.lidaEm,
        remetente: usuario.nome,
      })
      .from(notificacao)
      .leftJoin(
        usuarioEscritorio,
        and(
          eq(usuarioEscritorio.escritorioId, escritorioId),
          eq(usuarioEscritorio.usuarioId, notificacao.criadoPor),
        ),
      )
      .leftJoin(usuario, eq(usuario.id, usuarioEscritorio.usuarioId))
      .where(filtro)
      .orderBy(desc(notificacao.criadoEm), desc(notificacao.id))
      .limit(entrada.pageSize)
      .offset((entrada.page - 1) * entrada.pageSize),
    ctx.db.select({ total: count() }).from(notificacao).where(filtro),
  ]);
  return {
    itens: itens.map((item) => ({ ...item, link: linkInterno(item.link) })),
    total: resumo.total,
    page: entrada.page,
    pageSize: entrada.pageSize,
  };
}

export async function marcarNotificacaoLida(
  ctx: Contexto,
  id: string,
  lida = true,
): Promise<void> {
  const inexistente = () =>
    new ErroNegocio(
      "notificacao_nao_encontrada",
      "Notificação não encontrada",
      404,
    );
  if (!/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n)
    throw inexistente();

  const [registro] = await ctx.db
    .update(notificacao)
    .set({
      lidaEm: lida
        ? sql`coalesce(${notificacao.lidaEm}, ${ctx.agora.toISOString()}::timestamptz)`
        : null,
    })
    .where(and(doDestinatario(ctx), eq(notificacao.id, BigInt(id))))
    .returning({ id: notificacao.id });
  if (!registro) throw inexistente();
}
