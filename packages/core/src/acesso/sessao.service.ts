import { createHmac } from "node:crypto";
import type { Banco } from "@curciol/db";
import {
  escritorio,
  grupo,
  logAcesso,
  sessao,
  usuario,
  usuarioEscritorio,
  usuarioGrupo,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, asc, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import type { Contexto, SessaoApi } from "../contexto.ts";
import { carregarPermissoes } from "./consultar-permissoes.ts";
import {
  gerarToken,
  hashToken,
  tokenValido,
  type TransacaoAcesso as Tx,
} from "./token.service.ts";

type Credencial = { db: Banco; token: string; agora?: Date };
const hora = 3600000;
const sessaoInvalida = () =>
  new ErroNegocio("sem_sessao", "Sessão necessária", 401);

export function csrfDaSessao(token: string): string {
  return createHmac("sha256", token).update("curciol:csrf").digest("base64url");
}

function sessaoVigente(token: string, agora: Date) {
  return and(
    eq(sessao.id, hashToken(token)),
    eq(sessao.tipo, "equipe"),
    isNull(sessao.revogadaEm),
    gt(sessao.expiraEm, agora),
    gt(sessao.ultimoUsoEm, new Date(agora.getTime() - 8 * hora)),
  );
}

export async function listarEscritoriosDoUsuario(
  db: Banco | Tx,
  usuarioId: bigint,
) {
  return db
    .select({ id: escritorio.id, nome: escritorio.nome })
    .from(usuarioEscritorio)
    .innerJoin(escritorio, eq(escritorio.id, usuarioEscritorio.escritorioId))
    .where(
      and(
        eq(usuarioEscritorio.usuarioId, usuarioId),
        isNull(escritorio.excluidoEm),
      ),
    )
    .orderBy(
      desc(usuarioEscritorio.padrao),
      asc(escritorio.nome),
      asc(escritorio.id),
    );
}

export async function codigosDeGrupo(db: Banco | Tx, usuarioId: bigint) {
  const perfis = await db
    .select({ codigo: grupo.codigo })
    .from(usuarioGrupo)
    .innerJoin(grupo, eq(grupo.id, usuarioGrupo.grupoId))
    .where(eq(usuarioGrupo.usuarioId, usuarioId));
  return new Set(perfis.map(({ codigo }) => codigo));
}

async function registrarAcesso(
  tx: Tx,
  acesso: {
    usuarioId: bigint;
    escritorioId: bigint | null;
    ip: string;
    userAgent: string;
  },
  agora: Date,
) {
  if (acesso.escritorioId === null) return null;
  const [registro] = await tx
    .insert(logAcesso)
    .values({
      ...acesso,
      escritorioId: acesso.escritorioId,
      loginEm: agora,
    })
    .returning({ id: logAcesso.id });
  return registro.id;
}

export async function criarSessaoEquipe(
  tx: Tx,
  acesso: {
    usuarioId: bigint;
    escritorioId: bigint | null;
    ip: string;
    userAgent: string;
  },
  agora: Date,
): Promise<string> {
  const token = gerarToken();
  const logAcessoId = await registrarAcesso(tx, acesso, agora);
  await tx.insert(sessao).values({
    ...acesso,
    logAcessoId,
    id: hashToken(token),
    tipo: "equipe",
    criadoEm: agora,
    ultimoUsoEm: agora,
    expiraEm: new Date(agora.getTime() + 12 * hora),
  });
  return token;
}

export async function resolverSessaoEquipe(
  db: Banco,
  token: string,
  agora = new Date(),
): Promise<SessaoApi | null> {
  if (!tokenValido(token)) return null;
  return db.transaction(async (tx) => {
    const filtro = sessaoVigente(token, agora);
    const [atual] = await tx
      .select({
        id: usuario.id,
        nome: usuario.nome,
        escritorioId: escritorio.id,
      })
      .from(sessao)
      .innerJoin(usuario, eq(usuario.id, sessao.usuarioId))
      .innerJoin(
        usuarioEscritorio,
        and(
          eq(usuarioEscritorio.usuarioId, usuario.id),
          eq(usuarioEscritorio.escritorioId, sessao.escritorioId),
        ),
      )
      .innerJoin(escritorio, eq(escritorio.id, sessao.escritorioId))
      .where(
        and(
          filtro,
          eq(usuario.ativo, true),
          eq(usuario.precisaRedefinir, false),
          isNull(escritorio.excluidoEm),
        ),
      )
      .for("update", { of: sessao });
    if (!atual) return null;

    await tx
      .update(sessao)
      .set({
        ultimoUsoEm: sql`greatest(${sessao.ultimoUsoEm}, ${agora.toISOString()}::timestamptz)`,
      })
      .where(filtro);
    const perfis = await codigosDeGrupo(tx, atual.id);
    return {
      db,
      escritorioId: Number(atual.escritorioId),
      csrfToken: csrfDaSessao(token),
      sessaoReferencia: hashToken("financeiro:" + token),
      usuario: {
        id: Number(atual.id),
        nome: atual.nome,
        isAdmin: perfis.has("admin"),
        isSocio: perfis.has("socio"),
        isFinanceiro: perfis.has("financeiro"),
      },
      permissoes: await carregarPermissoes(tx, atual.id, atual.escritorioId),
    };
  });
}

async function alterarEscritorio(
  { db, token, agora = new Date() }: Credencial,
  destino: bigint | number,
  contexto?: Pick<Contexto, "usuario" | "escritorioId">,
): Promise<string> {
  if (!tokenValido(token)) throw sessaoInvalida();
  return db.transaction(async (tx) => {
    const filtro = sessaoVigente(token, agora);
    const [atual] = await tx
      .select({ sessao, usuarioId: usuario.id })
      .from(sessao)
      .innerJoin(usuario, eq(usuario.id, sessao.usuarioId))
      .where(
        and(
          filtro,
          eq(usuario.ativo, true),
          eq(usuario.precisaRedefinir, false),
        ),
      )
      .for("update", { of: sessao });
    if (!atual) throw sessaoInvalida();
    if (!contexto && atual.sessao.escritorioId !== null) throw sessaoInvalida();
    if (
      contexto &&
      (atual.sessao.escritorioId !== BigInt(contexto.escritorioId) ||
        atual.usuarioId !== BigInt(contexto.usuario.id))
    )
      throw sessaoInvalida();
    const vinculos = await listarEscritoriosDoUsuario(tx, atual.usuarioId);
    if (
      contexto &&
      !vinculos.some(({ id }) => id === BigInt(contexto.escritorioId))
    )
      throw sessaoInvalida();
    if (!vinculos.some(({ id }) => id === BigInt(destino))) {
      throw new ErroNegocio(
        "escritorio_sem_vinculo",
        "Escritório indisponível para este usuário",
        403,
      );
    }
    const anterior = atual.sessao;
    if (anterior.logAcessoId !== null && anterior.escritorioId !== null) {
      await tx
        .update(logAcesso)
        .set({ logoutEm: agora })
        .where(
          and(
            eq(logAcesso.id, anterior.logAcessoId),
            eq(logAcesso.escritorioId, anterior.escritorioId),
            isNull(logAcesso.logoutEm),
          ),
        );
    }
    const logAcessoId = await registrarAcesso(
      tx,
      {
        usuarioId: atual.usuarioId,
        escritorioId: BigInt(destino),
        ip: anterior.ip,
        userAgent: anterior.userAgent,
      },
      agora,
    );
    const renovado = gerarToken();
    await tx
      .update(sessao)
      .set({
        id: hashToken(renovado),
        escritorioId: BigInt(destino),
        logAcessoId,
        ultimoUsoEm: agora,
      })
      .where(filtro);
    return renovado;
  });
}

export function escolherEscritorio(
  credencial: Credencial,
  escritorioId: number | bigint,
) {
  return alterarEscritorio(credencial, escritorioId);
}

export function trocarEscritorio(
  ctx: Pick<Contexto, "db" | "usuario" | "escritorioId" | "agora"> & {
    token: string;
  },
  escritorioId: number | bigint,
) {
  return alterarEscritorio(ctx, escritorioId, ctx);
}

export async function revogarSessoesUsuario(
  tx: Tx,
  usuarioId: bigint,
  agora: Date,
) {
  const revogadas = await tx
    .update(sessao)
    .set({ revogadaEm: agora })
    .where(
      and(
        eq(sessao.usuarioId, usuarioId),
        eq(sessao.tipo, "equipe"),
        isNull(sessao.revogadaEm),
      ),
    )
    .returning({ logAcessoId: sessao.logAcessoId });
  const ids = revogadas.flatMap(({ logAcessoId }) =>
    logAcessoId === null ? [] : [logAcessoId],
  );
  if (ids.length)
    await tx
      .update(logAcesso)
      .set({ logoutEm: agora })
      .where(
        and(
          eq(logAcesso.usuarioId, usuarioId),
          inArray(logAcesso.id, ids),
          isNull(logAcesso.logoutEm),
        ),
      );
}

export async function logout({ db, token, agora = new Date() }: Credencial) {
  if (!tokenValido(token)) throw sessaoInvalida();
  await db.transaction(async (tx) => {
    const [revogada] = await tx
      .update(sessao)
      .set({ revogadaEm: agora })
      .where(sessaoVigente(token, agora))
      .returning({
        log: sessao.logAcessoId,
        escritorioId: sessao.escritorioId,
      });
    if (!revogada) throw sessaoInvalida();
    if (revogada.log !== null && revogada.escritorioId !== null)
      await tx
        .update(logAcesso)
        .set({ logoutEm: agora })
        .where(
          and(
            eq(logAcesso.id, revogada.log),
            eq(logAcesso.escritorioId, revogada.escritorioId),
            isNull(logAcesso.logoutEm),
          ),
        );
  });
}
