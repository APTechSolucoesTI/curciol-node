import { createHash } from "node:crypto";
import type { ReactNode } from "react";
import { NavegacaoPortal } from "../../../features/portal/navegacao";
import { PreferenciasPortal } from "../../../features/portal/tabelas";
import { exigirPortalPagina } from "../../../lib/sessao-portal-pagina";

export default async function LayoutClientePortal({
  children,
}: {
  children: ReactNode;
}) {
  const sessao = await exigirPortalPagina();
  const preferencia = createHash("sha256")
    .update(sessao.escritorioId + ":" + sessao.pessoaId)
    .digest("hex");
  return (
    <>
      <a
        href="#conteudo-portal"
        className="sr-only focus:not-sr-only focus:absolute focus:z-20 focus:m-2 focus:rounded-md focus:bg-card focus:p-3"
      >
        Ir para o conteúdo
      </a>
      <NavegacaoPortal csrfToken={sessao.csrfToken} />
      <main
        id="conteudo-portal"
        className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-6 sm:px-6"
      >
        <PreferenciasPortal escopo={preferencia}>{children}</PreferenciasPortal>
      </main>
    </>
  );
}
