import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { resolverSessaoPortal } from "@curciol/core/portal";
import { COOKIE_PORTAL } from "./api/portal-sessao";
import { obterBancoAcesso } from "./api/sessao";

export const exigirPortalPagina = cache(async () => {
  const token = (await cookies()).get(COOKIE_PORTAL)?.value;
  const db = token ? obterBancoAcesso() : undefined;
  const sessao = db && token ? await resolverSessaoPortal(db, token) : null;
  if (!sessao) redirect("/portal/login");
  return sessao;
});
