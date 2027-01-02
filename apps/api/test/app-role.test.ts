// The running app's own database sign-in: it can sell things, and it can't rewrite what happened. And changing the key that locks secrets.
import { createCipheriv, randomBytes } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { setUpAppRole } from "../src/app-role";
import { config } from "../src/config";
import { unseal } from "../src/crypto";
import { pool, q } from "../src/db";
import { migrate } from "../src/migrate";
import { reseal } from "../src/reseal";
import { post } from "../src/ledger";
import { tx } from "../src/db";
const name = `app_${randomBytes(4).toString("hex")}`, url = () => { const u = new URL(config.DATABASE_URL); u.username = name; u.password = "a-test-only-password"; return u.toString(); };
let app: pg.Pool, brand: string;
beforeAll(async () => {
  await pool.query("drop schema public cascade; create schema public"); await migrate();
  const [u] = await q(pool, "insert into users (email, name, ref_code) values ('role@campus.example', 'Role', 'ROLETEST') returning id");
  [{ id: brand }] = await q(pool, "insert into brands (owner_id, slug, name, tagline, category, website_url, status) values ($1, 'role', 'Role', 'A test shop', 'food', 'https://role.example', 'approved') returning id", [u.id]) as any;
  await setUpAppRole(url()); await setUpAppRole(url()); // every update runs it again
  app = new pg.Pool({ connectionString: url(), max: 2 });
});
afterAll(async () => { await app.end(); await pool.query(`drop owned by ${name}`); await pool.query(`drop role ${name}`); await pool.end(); });
const refused = (sql: string) => expect(app.query(sql), sql).rejects.toMatchObject({ code: "42501" });
it("can add to the books and change ordinary rows", async () => {
  await tx((c) => post(c, "fund:role", [{ kind: "external", amount: -500_00 }, { kind: "brand_funds", owner: brand, amount: 500_00 }]));
  await app.query("update brands set tagline = 'Changed' where id = $1", [brand]);
  const [a] = (await app.query("select id from accounts where kind = 'brand_funds' and owner_id = $1", [brand])).rows;
  const c = await app.connect();
  try { await c.query("begin"); const j = (await c.query("insert into journals (ref) values ('role:1') returning id")).rows[0].id; await c.query("select 1 from accounts where id = $1 for update", [a.id]); expect(j).toBeTruthy(); await c.query("rollback"); } finally { c.release(); }
  expect((await q(pool, "select coalesce(sum(amount_paise), 0)::bigint n from entries"))[0].n).toBe(0);
});
it("can't rewrite the books or the activity log", async () => {
  for (const t of ["entries", "journals", "audit_log", "brand_activity", "order_events"]) { await refused(`delete from ${t}`); await refused(`truncate ${t} cascade`); }
  await refused("update entries set amount_paise = 1"); await refused("delete from migrations");
});
it("can't change tables, switch off a guard or make other sign-ins", async () => {
  await refused("alter table entries disable trigger all"); await refused("drop table entries"); await refused("create table mine (x int)"); await refused("create role someone_else"); await refused("alter table brands add column x int");
  await expect(app.query(`alter role ${name} superuser`)).rejects.toThrow();
});
it("won't take the owner's own sign-in for the app's", async () => { const u = new URL(url()); u.username = (await q(pool, "select current_user u"))[0].u; await expect(setUpAppRole(u.toString())).rejects.toThrow(/different user/); });
it("locks stored secrets again with the newest key, and can run twice", async () => {
  const old = randomBytes(32), lock = (k: Buffer, text: string) => { const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", k, iv), body = Buffer.concat([c.update(text), c.final()]); return Buffer.concat([iv, c.getAuthTag(), body]); };
  await pool.query("update brands set secret_enc = $2 where id = $1", [brand, lock(old, "shop-secret")]);
  expect((await reseal()).stuck).toEqual([`brands ${brand}`]);
  config.secretKeys.push(old);
  expect(await reseal()).toEqual({ done: 1, stuck: [] }); expect(await reseal()).toEqual({ done: 1, stuck: [] });
  config.secretKeys.pop();
  expect(unseal((await q(pool, "select secret_enc v from brands where id = $1", [brand]))[0].v)).toBe("shop-secret");
});
