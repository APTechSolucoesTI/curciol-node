import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { NextConfig } from "next";

const envLocal = resolve(process.cwd(), "../../.env");
if (process.env.NODE_ENV === "development" && existsSync(envLocal))
  process.loadEnvFile(envLocal);

const e2e = process.env.CURCIOL_E2E === "1";
const nextConfig: NextConfig = {
  output: "standalone",
  distDir: e2e ? ".next/e2e" : ".next",
  typescript: e2e ? { tsconfigPath: "tsconfig.e2e.json" } : undefined,
  serverExternalPackages: ["@node-rs/argon2", "pdfmake", "exceljs"],
  outputFileTracingRoot: resolve(process.cwd(), "../.."),
  outputFileTracingIncludes: {
    // O Node 24 usa os exports module-sync destas dependências do ExcelJS.
    "/*": [
      "../../node_modules/async-function/*.mjs",
      "../../node_modules/generator-function/*.mjs",
    ],
  },
  transpilePackages: [
    "@curciol/ui",
    "@curciol/db",
    "@curciol/core",
    "@curciol/integrations",
    "@curciol/shared",
    "@curciol/documents",
  ],
};

export default nextConfig;
