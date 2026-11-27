import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { menuPorHref } from "../components/layout/menu";
import { resolverSessao } from "./api/sessao";

export const sessaoPagina = cache(async () => {
  const cookie = (await headers()).get("cookie") ?? "";
  return resolverSessao(
    new Request("http://curciol.local", { headers: { cookie } }),
  );
});

export async function exigirSessaoPagina() {
  const sessao = await sessaoPagina();
  if (!sessao) {
    const caminho = destinoAposLogin(
      (await headers()).get("x-curciol-caminho"),
    );
    redirect(
      caminho === "/"
        ? "/login"
        : "/login?proximo=" + encodeURIComponent(caminho),
    );
  }
  return sessao;
}

export function destinoAposLogin(caminho: unknown) {
  return typeof caminho === "string" &&
    (caminho === "/perfil" || caminho === "/perfil/preferencias" || caminho === "/notificacoes" || /^\/tarefas\/[1-9]\d{0,18}$/.test(caminho) || menuPorHref.has(caminho))
    ? caminho
    : "/";
}
