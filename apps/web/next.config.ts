import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { NextConfig } from "next";

const envLocal = resolve(process.cwd(), "../../.env");
if (process.env.NODE_ENV === "development" && existsSync(envLocal))
  process.loadEnvFile(envLocal);

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["@node-rs/argon2"],
  outputFileTracingRoot: resolve(process.cwd(), "../.."),
  transpilePackages: [
    "@curciol/ui",
    "@curciol/db",
    "@curciol/core",
    "@curciol/integrations",
    "@curciol/shared",
  ],
};

export default nextConfig;
