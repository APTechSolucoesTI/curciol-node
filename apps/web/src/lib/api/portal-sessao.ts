import { resolverSessaoPortal } from "@curciol/core/portal";
import { obterBancoAcesso, tokenDaRequisicao } from "./sessao";

export const COOKIE_PORTAL = "portal_sid";

export function resolverPortal(
  request: Request,
  agora: Date,
  obterBanco = obterBancoAcesso,
) {
  const token = tokenDaRequisicao(request, COOKIE_PORTAL);
  const db = token ? obterBanco() : undefined;
  return db && token ? resolverSessaoPortal(db, token, agora) : null;
}
