import type { Banco as Db } from "@curciol/db";

export type Contexto = {
  db: Db;
  usuario: { id: number; nome: string; isAdmin: boolean; isSocio: boolean };
  escritorioId: number;
  permissoes: Set<string>;
  agora: Date;
  requestId: string;
};

export type ContextoPublico = Pick<Contexto, "agora" | "requestId">;
export type SessaoApi = Omit<Contexto, keyof ContextoPublico> & {
  csrfToken?: string;
};
export type ResolverSessao = (request: Request) => Promise<SessaoApi | null>;
