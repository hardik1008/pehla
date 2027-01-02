import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { setUpAppRole } from "./app-role";
import { appEnv } from "./config";
import { pool, tx, q } from "./db";
import { label, refuseOthers } from "./environment";
export async function migrate() {
  const dir = new URL("../migrations/", import.meta.url);
  await tx(async (c) => {
    await c.query("select pg_advisory_xact_lock(727274)");
    await refuseOthers(c, appEnv);
    await c.query("create table if not exists migrations (name text primary key, applied_at timestamptz not null default now())");
    const done = new Set((await q(c, "select name from migrations")).map((r) => r.name));
    for (const name of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
      if (done.has(name)) continue;
      await c.query(await readFile(new URL(name, dir), "utf8"));
      await c.query("insert into migrations (name) values ($1)", [name]);
      console.log("applied", name);
    }
    await label(c, appEnv);
  });
}
// Bundled into another program, such as the sample data, this file must not run by itself.
if (process.argv[1] === fileURLToPath(import.meta.url) && /migrate\.[jt]s$/.test(process.argv[1])) {
  // On a server, this runs as the owner and the app signs in as someone with fewer rights.
  try { await migrate(); if (process.env.APP_DATABASE_URL) { await setUpAppRole(process.env.APP_DATABASE_URL); console.log("the app's own sign-in is ready"); } } finally { await pool.end(); }
}
