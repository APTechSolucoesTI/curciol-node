import { defineConfig, devices } from "@playwright/test";
import { arquivosE2e, chaveCriptoE2e, emailE2e, urlBancoE2e, whatsappE2e } from "../../e2e/ambiente";

const url = "http://127.0.0.1:3102";
const usarBuild = process.env.CURCIOL_E2E_BUILD === "1";

export default defineConfig({
  testDir: "../../e2e",
  outputDir: "../../test-results",
  globalSetup: "../../e2e/preparar-acesso.ts",
  use: { baseURL: url, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: usarBuild
      ? "pnpm exec next start --hostname 127.0.0.1 --port 3102"
      : "pnpm dev --port 3102",
    url,
    timeout: 120_000,
    env: {
      DATABASE_URL: urlBancoE2e(),
      APP_URL: url,
      APP_ENV: "homologacao",
      APP_ENCRYPTION_KEY: chaveCriptoE2e(),
      DESTINOS_TESTE: [whatsappE2e, emailE2e].join(","),
      CURCIOL_E2E: usarBuild ? "0" : "1",
      FILES_DIR: arquivosE2e(),
    },
    reuseExistingServer: false,
  },
});
