import type { TransactionSql } from "postgres";

export type RegistrarRollback = (desfazer: () => Promise<void>) => void;

export type Etapa = {
  numero: string;
  nome: string;
  tabelas?: readonly string[];
  limpar?: (tx: TransactionSql) => Promise<void>;
  origens?: readonly string[];
  importar?: (
    tx: TransactionSql,
    registrarRollback: RegistrarRollback,
  ) => Promise<void>;
};
