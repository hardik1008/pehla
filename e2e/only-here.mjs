// Browser tests make accounts, orders and money, so they only run against this computer.
for (const k of ["BASE_URL", "ADMIN_URL", "BUSINESS_URL", "API_URL", "DATABASE_URL"]) {
  const v = process.env[k]; if (!v) continue;
  const h = new URL(v).hostname; if (!(h === "localhost" || h === "127.0.0.1" || h.endsWith(".localhost") || h.endsWith(".test"))) { console.error(`${k} points at ${h}. Browser tests only run on this computer.`); process.exit(1); }
}
