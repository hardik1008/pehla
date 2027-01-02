import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";
const dev = process.env.NODE_ENV !== "production";
// What a page may load is set in proxy.ts, with a fresh number for each view.
const config: NextConfig = {
  transpilePackages: ["@cashvapas/shared", "@cashvapas/web-ui"],
  poweredByHeader: false,
  devIndicators: false,
  output: "standalone",
  // Lets a second copy run from the same folder, for tests.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  outputFileTracingRoot: fileURLToPath(new URL("../../", import.meta.url)),
  // The admin API is only reachable through the admin app.
  rewrites: async () => [{ source: "/api/:path((?!v1/admin(?:/|$)).*)", destination: `${process.env.API_URL ?? "http://localhost:4000"}/:path` }],
  headers: async () => [{ source: "/:path*", headers: [
    { key: "x-content-type-options", value: "nosniff" },
    { key: "permissions-policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" }, { key: "referrer-policy", value: "strict-origin-when-cross-origin" }, { key: "x-robots-tag", value: "noindex, nofollow" },
    ...(dev ? [] : [{ key: "strict-transport-security", value: "max-age=31536000; includeSubDomains" }]),
  ] }],
};
export default config;
