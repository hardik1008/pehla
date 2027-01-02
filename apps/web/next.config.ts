import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";
const dev = process.env.NODE_ENV !== "production";
const csp = `default-src 'self'; script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'${dev ? " ws:" : ""}; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`;
const config: NextConfig = {
  transpilePackages: ["@cashvapas/shared", "@cashvapas/web-ui"],
  poweredByHeader: false,
  devIndicators: false,
  output: "standalone",
  // Lets a second copy run from the same folder, for tests.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  outputFileTracingRoot: fileURLToPath(new URL("../../", import.meta.url)),
  // Founders have their own app. Old links, emails and bookmarks still work.
  redirects: async () => [{ source: "/studio/:path*", destination: `${process.env.NEXT_PUBLIC_BUSINESS_URL ?? "http://localhost:3002"}/:path*`, permanent: false }],
  // The admin API is only reachable through the admin app.
  rewrites: async () => [{ source: "/api/:path((?!v1/admin(?:/|$)).*)", destination: `${process.env.API_URL ?? "http://localhost:4000"}/:path` }],
  headers: async () => [{ source: "/:path*", headers: [
    { key: "content-security-policy", value: csp }, { key: "x-content-type-options", value: "nosniff" },
    { key: "permissions-policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" }, { key: "referrer-policy", value: "strict-origin-when-cross-origin" },
    ...(dev ? [] : [{ key: "strict-transport-security", value: "max-age=31536000; includeSubDomains" }]),
  ] }, { source: "/sw.js", headers: [{ key: "cache-control", value: "no-cache" }] }],
};
export default config;
