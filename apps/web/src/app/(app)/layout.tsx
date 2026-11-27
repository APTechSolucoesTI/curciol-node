import type { ReactNode } from "react";
import { listarEscritoriosDoUsuario } from "@curciol/core/acesso";
import { lerPreferenciaSistema } from "@curciol/core/preferencias/sistema";
import { WorkspaceShell } from "../../components/layout/workspace-shell";
import { exigirSessaoPagina } from "../../lib/sessao-pagina";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const ctx = await exigirSessaoPagina();
  const [oficinas, preferencias] = await Promise.all([
    listarEscritoriosDoUsuario(ctx.db, BigInt(ctx.usuario.id)),
    lerPreferenciaSistema(ctx),
  ]);
  const unidades = oficinas.map((u) => ({ ...u, id: Number(u.id) }));
  return (
    <WorkspaceShell
      preferencias={preferencias}
      acesso={{
        ...ctx.usuario,
        escritorios: unidades,
        escritorioId: ctx.escritorioId,
        permissoes: [...ctx.permissoes],
      }}
    >
      {children}
    </WorkspaceShell>
  );
}
