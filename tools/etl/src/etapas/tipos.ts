import type { TransactionSql } from "postgres";

export type Etapa = {
  numero: string;
  nome: string;
  tabelas?: readonly string[];
  importar?: (tx: TransactionSql) => Promise<void>;
};
