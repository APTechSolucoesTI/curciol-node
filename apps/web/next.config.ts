import { resolve } from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: resolve(process.cwd(), "../.."),
  transpilePackages: [
    "@curciol/ui",
    "@curciol/db",
    "@curciol/core",
    "@curciol/shared",
  ],
};

export default nextConfig;
