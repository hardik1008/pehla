import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";
const dev = process.env.NODE_ENV !== "production";
const csp = `default-src 'self'; script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'${dev ? " ws:" : ""}; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`;
const config: NextConfig = {
  transpilePackages: ["@cashvapas/shared", "@cashvapas/web-ui"],
  poweredByHeader: false,
  devIndicators: false,
  output: "standalone",
  outputFileTracingRoot: fileURLToPath(new URL("../../", import.meta.url)),
  // The admin API is only reachable through the admin app.
  rewrites: async () => [{ source: "/api/:path((?!v1/admin(?:/|$)).*)", destination: `${process.env.API_URL ?? "http://localhost:4000"}/:path` }],
  headers: async () => [{ source: "/:path*", headers: [
    { key: "content-security-policy", value: csp }, { key: "x-content-type-options", value: "nosniff" },
    { key: "referrer-policy", value: "strict-origin-when-cross-origin" },
    ...(dev ? [] : [{ key: "strict-transport-security", value: "max-age=31536000; includeSubDomains" }]),
  ] }, { source: "/sw.js", headers: [{ key: "cache-control", value: "no-cache" }] }],
};
export default config;
