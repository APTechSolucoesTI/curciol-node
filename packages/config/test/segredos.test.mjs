import { expect, it } from "vitest";
import {
  arquivoPrivado,
  padraoDeSegredo,
} from "../../../scripts/verificar-segredos.mjs";

it("13/RN-SEG-014: detecta credenciais reconhecíveis sem bloquear exemplos", () => {
  const padrao = new RegExp(padraoDeSegredo);
  expect(padrao.test("ghp_" + "F".repeat(36))).toBe(true);
  expect(padrao.test("-----BEGIN " + "OPENSSH PRIVATE KEY-----")).toBe(true);
  expect(padrao.test("APP_ENCRYPTION_KEY=" + "a".repeat(64))).toBe(true);
  expect(padrao.test("APP_ENCRYPTION_KEY=defina-no-cofre")).toBe(false);
  expect(padrao.test("ETL_DESTINO_DATABASE_URL=")).toBe(false);
  expect(padrao.test("NEXT_PUBLIC_" + "INTEGRACAO_TOKEN = definido")).toBe(true);
  expect(arquivoPrivado("apps/web/.env.local")).toBe(true);
  expect(arquivoPrivado(".env.example")).toBe(false);
});
