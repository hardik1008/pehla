import type pg from "pg";
import { q, tx } from "./db";
/** Nobody changes these after the fact. Triggers refuse it too, but the running app isn't allowed to remove a trigger either. */
const ONLY_ADDED_TO = ["entries", "journals", "audit_log", "brand_activity", "order_events", "offer_terms", "old_codes"];
/** Gives the running app a sign-in of its own: it can use the data, but not change tables, drop them or rewrite the books. Runs after every update, so new tables are covered. */
export async function setUpAppRole(appUrl: string) {
  const u = new URL(appUrl), name = decodeURIComponent(u.username), password = decodeURIComponent(u.password);
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(name) || !password) throw new Error("APP_DATABASE_URL needs a simple user name and a password");
  await tx(async (c) => {
    await c.query("select pg_advisory_xact_lock(727276)");
    if ((await q(c, "select current_user = $1 same", [name]))[0].same) throw new Error("APP_DATABASE_URL must be a different user from the one that updates the database");
    const say = async (sql: string, args: unknown[]) => c.query((await q(c, `select format($1, ${args.map((_, i) => `$${i + 2}::text`).join(", ")}) s`, [sql, ...args]))[0].s);
    if (!(await q(c, "select 1 from pg_roles where rolname = $1", [name])).length) await say("create role %I", [name]);
    await say("alter role %I login nosuperuser nocreatedb nocreaterole nobypassrls password %L", [name, password]);
    await grants(c, name, say);
  });
}
async function grants(c: pg.PoolClient, name: string, say: (sql: string, args: unknown[]) => Promise<unknown>) {
  const [{ db }] = await q(c, "select current_database() db") as any;
  await say("grant connect on database %I to %I", [db, name]);
  await c.query("revoke create on schema public from public");
  await say("grant usage on schema public to %I", [name]);
  await say("revoke all on all tables in schema public from %I", [name]);
  await say("grant select, insert, update, delete on all tables in schema public to %I", [name]);
  await say("grant usage, select on all sequences in schema public to %I", [name]);
  for (const t of ONLY_ADDED_TO) await say("revoke update, delete on %I from %I", [t, name]);
  for (const t of ["migrations", "environment"]) await say("revoke insert, update, delete on %I from %I", [t, name]);
}
