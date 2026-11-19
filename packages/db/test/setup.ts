import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, afterEach, beforeAll } from "vitest";
import { criarDb } from "../src/client.ts";

const envPath = new URL("../../../.env", import.meta.url);
if (existsSync(envPath)) process.loadEnvFile(envPath);

function urlDeTeste(): string {
  const configurada = process.env.DATABASE_URL_TEST;
  if (!configurada)
    throw new Error("Defina DATABASE_URL_TEST para o PostgreSQL de testes.");
  const url = new URL(configurada);
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  const destinoDeTeste =
    (loopback && url.port === "5433") ||
    (url.hostname === "db-test" && ["", "5432"].includes(url.port));
  if (
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    !destinoDeTeste ||
    url.pathname !== "/curciol_test" ||
    url.search
  ) {
    throw new Error(
      "A suíte só pode limpar o PostgreSQL isolado do Docker de testes.",
    );
  }

  return configurada;
}

export const dbTeste = criarDb(urlDeTeste());

const migrationsFolder = fileURLToPath(
  new URL("../migrations", import.meta.url),
);

beforeAll(async () => {
  await migrate(dbTeste, { migrationsFolder });
});

afterEach(async () => {
  const tabelas = await dbTeste.execute<{ table_name: string }>(sql`
    select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
  `);
  if (!tabelas.length) return;
  const referencias = tabelas.map(
    ({ table_name }) => sql`public.${sql.identifier(table_name)}`,
  );
  await dbTeste.execute(
    sql`truncate table ${sql.join(referencias, sql`, `)} restart identity cascade`,
  );
});

afterAll(async () => {
  await dbTeste.$client.end({ timeout: 2 });
});
