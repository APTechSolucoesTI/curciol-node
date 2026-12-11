import type { PaginaPortal } from "@curciol/shared/portal";
import { and, gte, lte, type SQLWrapper } from "drizzle-orm";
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

export function limitarDias(campo: SQLWrapper, periodo?: [string, string]) {
  const [de, ate] = periodo ?? [];
  return and(
    de ? gte(campo, de) : undefined,
    ate ? lte(campo, ate) : undefined,
  );
}

export function respostaPaginada<T>(
  { page, pageSize }: PaginaPortal,
  itens: T[],
  total: number,
) {
  return { itens, total, page, pageSize };
}
