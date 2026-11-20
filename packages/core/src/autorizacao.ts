import { ErroNegocio } from "@curciol/shared/erros";
import type { Contexto } from "./contexto";

export function temPermissao(
  { usuario, permissoes }: Contexto,
  permissao: string,
): boolean {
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
