import { resolve } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { urlBancoE2e } from "../../e2e/ambiente";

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
      CURCIOL_E2E: usarBuild ? "0" : "1",
      FILES_DIR: resolve(process.cwd(), "../../.tooling/arquivos-e2e"),
    },
    reuseExistingServer: false,
  },
});
