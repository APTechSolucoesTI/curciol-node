import { existsSync } from "node:fs";
import { criarDb } from "@curciol/db";
import { semearAcessoDoMenu } from "../src/lib/seed-acesso.ts";

const arquivo = new URL("../../../.env", import.meta.url);
if (existsSync(arquivo)) process.loadEnvFile(arquivo);

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Configure DATABASE_URL antes de executar o seed.");
const db = criarDb(url);
try {
  await semearAcessoDoMenu(db);
  process.stdout.write("Grupos e programas de acesso conferidos.\n");
} catch {
  process.stderr.write(
    "Não foi possível concluir o seed de acesso. Verifique a conexão e as migrações.\n",
  );
  process.exitCode = 1;
} finally {
  await db.$client.end({ timeout: 5 });
}
