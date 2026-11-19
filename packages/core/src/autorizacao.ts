import { ErroNegocio } from "@curciol/shared/erros";
import type { Contexto } from "./contexto";

export function exigir(
  { usuario, permissoes }: Contexto,
  permissao: string,
): void {
  const administrativa =
    permissao.startsWith("admin:") || permissao.startsWith("admin-");
  if (
    usuario.isAdmin ||
    (usuario.isSocio ? !administrativa : permissoes.has(permissao))
  )
    return;

  throw new ErroNegocio(
    "sem_permissao",
    "Você não tem permissão para esta ação",
    403,
  );
}
