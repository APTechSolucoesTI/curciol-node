import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

const envPath = new URL("../../.env", import.meta.url);
if (existsSync(envPath)) process.loadEnvFile(envPath);

const url = process.env.DATABASE_URL;

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/index.ts",
  out: "./migrations",
  ...(url && { dbCredentials: { url } }),
});
