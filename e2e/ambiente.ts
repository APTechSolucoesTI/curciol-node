import { resolve } from "node:path";
import { existsSync } from "node:fs";
import { randomBytes } from "node:crypto";

export const whatsappE2e = "5519999990000";
export const emailE2e = "smtp-e2e@example.test";

export function arquivosE2e() {
  return resolve(process.cwd(), "../../.tooling/arquivos-e2e");
}

export function chaveCriptoE2e() {
  process.env.CURCIOL_CHAVE_CRIPTO_E2E ??= randomBytes(32).toString("hex");
  return process.env.CURCIOL_CHAVE_CRIPTO_E2E;
}

export function urlBancoE2e() {
  const arquivo = resolve(process.cwd(), "../../.env");
  if (existsSync(arquivo)) process.loadEnvFile(arquivo);
  const valor = process.env.DATABASE_URL_TEST;
  if (!valor)
    throw new Error("Defina DATABASE_URL_TEST para os testes de navegador.");
  const url = new URL(valor);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    url.pathname !== "/curciol_test" ||
    url.search ||
    !(
      (["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) &&
        url.port === "5433") ||
      (url.hostname === "db-test" && ["", "5432"].includes(url.port))
    )
  )
    throw new Error("Use o PostgreSQL isolado de testes.");
  return valor;
}
