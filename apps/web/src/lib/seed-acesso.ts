import type { Banco } from "@curciol/db";
import { semearAcesso } from "@curciol/db/seed/acesso";
import { menuPorHref } from "../components/layout/menu.ts";

export function semearAcessoDoMenu(db: Banco): Promise<void> {
  return semearAcesso(
    db,
    [...menuPorHref.values()].map(({ programa, rotulo, href }) => {
      const prefixo = href.split("/")[1];
      return {
        codigo: programa,
        nome: rotulo,
        modulo: prefixo === "admin" ? "administracao" : prefixo,
      };
    }),
  );
}
