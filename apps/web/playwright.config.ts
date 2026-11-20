import { defineConfig, devices } from "@playwright/test";

const url = "http://127.0.0.1:3102";

export default defineConfig({
  testDir: "../../e2e",
  outputDir: "../../test-results",
  use: { baseURL: url, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "pnpm dev --port 3102",
    url,
    timeout: 120_000,
    env: { DATABASE_URL: "", APP_URL: url },
    reuseExistingServer: false,
  },
});
