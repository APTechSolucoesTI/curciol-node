import { fileURLToPath } from "node:url";
import { criarDb } from "@curciol/db";
import { migrate } from "drizzle-orm/postgres-js/migrator";

const db = criarDb(process.env.DATABASE_URL ?? "");
try {
  await migrate(db, {
    migrationsFolder: fileURLToPath(
      new URL("../../packages/db/migrations/", import.meta.url),
    ),
  });
  process.stdout.write("Migrações aplicadas.\n");
} catch {
  process.stderr.write("Falha ao aplicar as migrações versionadas.\n");
  process.exitCode = 1;
} finally {
  await db.$client.end({ timeout: 2 });
}
