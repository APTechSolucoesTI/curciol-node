import type { ReactNode } from "react";
import { listarEscritoriosDoUsuario } from "@curciol/core/acesso";
import { WorkspaceShell } from "../../components/layout/workspace-shell";
import { exigirSessaoPagina } from "../../lib/sessao-pagina";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const ctx = await exigirSessaoPagina();
  const oficinas = await listarEscritoriosDoUsuario(
    ctx.db,
    BigInt(ctx.usuario.id),
  );
  const unidades = oficinas.map((u) => ({ ...u, id: Number(u.id) }));
  return (
    <WorkspaceShell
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
