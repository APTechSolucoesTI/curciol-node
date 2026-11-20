import { resolve } from "node:path";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { criarDb } from "../packages/db/src/client.ts";
import { garantirCidadeTeste } from "../packages/db/test/fixtures.ts";
import { semearAcessoDoMenu } from "../apps/web/src/lib/seed-acesso.ts";
import { urlBancoE2e } from "./ambiente";

export default async function preparar() {
  const db = criarDb(urlBancoE2e());
  try {
    await migrate(db, {
      migrationsFolder: resolve(process.cwd(), "../../packages/db/migrations"),
    });
    await semearAcessoDoMenu(db);
    await garantirCidadeTeste(db);
  } finally {
    await db.$client.end({ timeout: 2 });
  }
}
