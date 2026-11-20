import { ErroNegocio } from "@curciol/shared/erros";
import type { Contexto } from "./contexto";

const leiturasDeAuditoria = new Set([
  "admin-logs-acesso:ver",
  "admin-logs-alteracao:ver",
  "admin-usuarios-online:ver",
]);

export function temPermissao(
  { usuario, permissoes }: Pick<Contexto, "usuario" | "permissoes">,
  permissao: string,
): boolean {
  if (leiturasDeAuditoria.has(permissao))
    return usuario.isAdmin || usuario.isSocio;
  if (
    permissao.startsWith("admin-grupos:") ||
    permissao === "admin-usuarios-online:editar"
  )
    return usuario.isAdmin;
  const administrativa =
    permissao.startsWith("admin:") || permissao.startsWith("admin-");
  return (
    usuario.isAdmin ||
    (usuario.isSocio ? !administrativa : permissoes.has(permissao))
  );
}

export function exigir(ctx: Contexto, permissao: string): void {
  if (temPermissao(ctx, permissao)) return;

  throw new ErroNegocio(
    "sem_permissao",
    "Você não tem permissão para esta ação",
    403,
  );
}
