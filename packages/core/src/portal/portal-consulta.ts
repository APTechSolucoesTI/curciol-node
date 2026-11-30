import type { PaginaPortal } from "@curciol/shared/portal";
import type { SessaoPortal } from "./portal-sessao.ts";
import type { TransacaoAcesso } from "../acesso/token.service.ts";

export function lerNoPortal<T>(
  sessao: SessaoPortal,
  consultar: (tx: TransacaoAcesso) => Promise<T>,
) {
  return sessao.db.transaction(consultar, {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}

export function deslocamento({ page, pageSize }: PaginaPortal) {
  return (page - 1) * pageSize;
}

export function respostaPaginada<T>(
  { page, pageSize }: PaginaPortal,
  itens: T[],
  total: number,
) {
  return { itens, total, page, pageSize };
}
