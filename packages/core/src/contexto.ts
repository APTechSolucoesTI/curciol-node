import type { Banco as Db } from "@curciol/db";
import type { DependenciasRequisicao } from "./processos/requisicao-dados.ts";

export type Contexto = {
  db: Db;
  usuario: {
    id: number;
    nome: string;
    isAdmin: boolean;
    isSocio: boolean;
    isFinanceiro?: boolean;
  };
  escritorioId: number;
  permissoes: Set<string>;
  agora: Date;
  requestId: string;
  sessaoReferencia?: string;
  financeiroRequisicao?: Pick<DependenciasRequisicao, "conferirFinanceiro">;
};

export type ContextoPublico = Pick<Contexto, "agora" | "requestId">;
export type SessaoApi = Omit<Contexto, keyof ContextoPublico> & {
  csrfToken?: string;
};
export type ResolverSessao = (request: Request) => Promise<SessaoApi | null>;
