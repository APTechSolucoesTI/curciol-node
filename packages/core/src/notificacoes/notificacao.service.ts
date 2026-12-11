import { notificacao, usuario, usuarioEscritorio } from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { inicioDoDiaSP, somarDiasEmSP } from "@curciol/shared/datas";
import { and, asc, count, desc, eq, gte, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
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
    q?: string;
    titulo?: string;
    mensagem?: string;
    remetente?: string;
    inicio?: string;
    fim?: string;
    lida?: "sim" | "nao";
    sort?: "titulo" | "mensagem" | "remetente" | "criadoEm" | "lida";
    dir?: "asc" | "desc";
    page: number;
    pageSize: number;
  },
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const filtro = and(
    doDestinatario(ctx),
    entrada.q ? or(
      contemTexto(notificacao.titulo, entrada.q),
      contemTexto(notificacao.mensagem, entrada.q),
      contemTexto(usuario.nome, entrada.q),
    ) : undefined,
    entrada.remetente ? contemTexto(usuario.nome, entrada.remetente) : undefined,
    entrada.inicio ? gte(notificacao.criadoEm, inicioDoDiaSP(entrada.inicio)) : undefined,
    entrada.fim ? lt(notificacao.criadoEm, somarDiasEmSP(entrada.fim, 1)) : undefined,
    entrada.lida === "sim" ? isNotNull(notificacao.lidaEm) : entrada.lida === "nao" ? isNull(notificacao.lidaEm) : undefined,
    entrada.titulo
      ? contemTexto(notificacao.titulo, entrada.titulo)
      : undefined,
    entrada.mensagem
      ? contemTexto(notificacao.mensagem, entrada.mensagem)
      : undefined,
  );
  const vinculo = and(
    eq(usuarioEscritorio.escritorioId, escritorioId),
    eq(usuarioEscritorio.usuarioId, notificacao.criadoPor),
  );
  const colunas = {
    titulo: notificacao.titulo,
    mensagem: notificacao.mensagem,
    remetente: usuario.nome,
    criadoEm: notificacao.criadoEm,
    lida: sql`${notificacao.lidaEm} is not null`,
  };
  const ordem = entrada.sort
    ? (entrada.dir === "desc" ? desc : asc)(colunas[entrada.sort])
    : desc(notificacao.criadoEm);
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
      .leftJoin(usuarioEscritorio, vinculo)
      .leftJoin(usuario, eq(usuario.id, usuarioEscritorio.usuarioId))
      .where(filtro)
      .orderBy(ordem, desc(notificacao.id))
      .limit(entrada.pageSize)
      .offset((entrada.page - 1) * entrada.pageSize),
    ctx.db.select({ total: count() }).from(notificacao)
      .leftJoin(usuarioEscritorio, vinculo)
      .leftJoin(usuario, eq(usuario.id, usuarioEscritorio.usuarioId))
      .where(filtro),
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
