import { criarDb, type Banco } from "@curciol/db";
import { resolverSessaoEquipe } from "@curciol/core/acesso";
import type { ResolverSessao } from "@curciol/core/contexto";
import { cookieDaRequisicao } from "./csrf";

export const COOKIE_SESSAO = "sid";
let banco: Banco | undefined;

export function obterBancoAcesso(): Banco | undefined {
  const url = process.env.DATABASE_URL;
  if (url) return (banco ??= criarDb(url));
}

export function tokenDaRequisicao(request: Request): string | undefined {
  const token = cookieDaRequisicao(request, COOKIE_SESSAO);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : undefined;
}

export function criarResolvedorSessao(
  obterBanco = obterBancoAcesso,
): ResolverSessao {
  return async (request) => {
    const token = tokenDaRequisicao(request);
    if (!token) return null;
    const db = obterBanco();
    return db ? resolverSessaoEquipe(db, token) : null;
  };
}

export const resolverSessao = criarResolvedorSessao();
