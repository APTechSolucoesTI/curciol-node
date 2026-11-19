import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema/plataforma.ts";

export function criarDb(url: string) {
  if (!url.trim()) throw new Error("Informe a URL do PostgreSQL.");
  return drizzle(postgres(url), { schema });
}

export type Banco = ReturnType<typeof criarDb>;
