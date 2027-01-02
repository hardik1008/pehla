// Pretend data and real data never meet: the settings, the label inside the database, the sample data script, and the cleanup that only hides.
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { FastifyInstance } from "fastify";
import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { buildApp } from "../src/app";
import { clearFeedCache } from "../src/feed-cache";
import { pool, q } from "../src/db";
import { checkDatabase, label, labelOf, refuseOthers } from "../src/environment";
import { confirmDue, recordOrder, refundOrder, reverseOrder } from "../src/rewards";
import { migrate } from "../src/migrate";
import { hide, putBack, report } from "../src/sample-data";

const api = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), tsx = createRequire(import.meta.url).resolve("tsx/cli");
/** Runs a file the way a server would, with only these settings. */
const run = (file: string, env: Record<string, string>, ...args: string[]) => new Promise<{ code: number; out: string }>((ok) => execFile(process.execPath, [tsx, file, ...args], { cwd: api, env: { PATH: process.env.PATH!, SystemRoot: process.env.SystemRoot ?? "", TEMP: process.env.TEMP ?? "", TMP: process.env.TMP ?? "", ...env } as any }, (e, a, b) => ok({ code: e ? (e as any).code ?? 1 : 0, out: a + b })));
const KEY = Buffer.alloc(32, 7).toString("base64"), server = (more: Record<string, string> = {}) => ({ NODE_ENV: "production", DATABASE_URL: process.env.DATABASE_URL!, APP_KEY: KEY, SMTP_URL: "smtp://localhost:2525", ...more });

let app: FastifyInstance, boss: Me, n = 0;
beforeAll(async () => { await pool.query("drop schema public cascade; create schema public"); await migrate(); app = await buildApp(); boss = await login("admin@campus.example"); });
afterAll(async () => { await app.close(); await pool.end(); });
type Me = Awaited<ReturnType<typeof login>>;
async function login(email = `p${++n}@college-a.in`) {
  const remoteAddress = `10.9.${++n >> 8}.${n & 255}`, { devCode, challengeId } = (await app.inject({ method: "POST", url: "/v1/auth/code", payload: { email }, remoteAddress })).json();
  const { user, token } = (await app.inject({ method: "POST", url: "/v1/auth/verify", payload: { challengeId, code: devCode }, headers: { "x-client": "mobile" }, remoteAddress })).json();
  return { user, email, call: (method: any, url: string, payload?: any) => app.inject({ method, url, payload, remoteAddress, headers: { authorization: `Bearer ${token}` } }) };
}
async function shop(ownerEmail?: string, site = `https://shop-${++n}.in`) {
  const owner = await login(ownerEmail), name = `Made ${++n}`, brand = (await owner.call("POST", "/v1/studio/brand", { name, tagline: "A fine shop", category: "food", palette: 1, websiteUrl: site })).json().id as string;
  const offer = (await owner.call("POST", "/v1/studio/offers", { title: "Cashback on all", landingUrl: `${site}/all`, publicBps: 1000, memberBps: 1000, sharerBps: 0, orderCapPaise: 1000_00, holdDays: 0, budgetPaise: 50_000_00 })).json().id as string;
  await owner.call("POST", "/v1/studio/connect", { method: "manual", settings: { channel: "whatsapp", handle: "9811122233" } }); await pool.query("update connections set status = 'live', certified_at = now() where brand_id = $1", [brand]);
  await boss.call("POST", `/v1/admin/brands/${brand}/status`, { status: "approved" }); await boss.call("POST", `/v1/admin/offers/${offer}/status`, { status: "live" });
  expect((await boss.call("POST", `/v1/admin/brands/${brand}/funds`, { amountPaise: 5000_00, reference: `BANK ${++n}` })).statusCode).toBe(200);
  return { owner, brand, offer, name };
}
type Shop = Awaited<ReturnType<typeof shop>>;
async function order(s: Shop, who: Me, orderId: string, amountPaise: number) {
  const { code } = (await who.call("POST", "/v1/clicks", { offerId: s.offer })).json(), [k] = await q(pool, "select id from clicks where code = $1", [code]);
  return recordOrder(s.brand, { clickId: k.id, orderId, amountPaise });
}
/** Everything that must never change in a cleanup. */
const books = async () => (await q(pool, `select (select md5(coalesce(string_agg(e::text, '|' order by e.id), '')) from entries e) entries, (select md5(coalesce(string_agg(j::text, '|' order by j.id), '')) from journals j) journals, (select md5(coalesce(string_agg(v::text, '|' order by v.id), '')) from conversions v) orders,
  (select md5(coalesce(string_agg(p::text, '|' order by p.id), '')) from payouts p) payouts, (select md5(coalesce(string_agg(a::text, '|' order by a.id), '')) from accounts a) accounts, (select count(*) from users) people, (select count(*) from brands) startups, (select count(*) from clicks) clicks`))[0];
/** As if this were another environment's database. Always undone. */
async function asIf(name: string | null, f: (c: PoolClient) => Promise<void>) {
  const c = await pool.connect();
  try { await c.query("begin"); await c.query("alter table environment disable trigger environment_append_only"); await c.query("delete from environment"); if (name) await c.query("insert into environment (name) values ($1)", [name]); await c.query("alter table environment enable trigger environment_append_only"); await f(c); } finally { await c.query("rollback"); c.release(); }
}
const refused = async (c: PoolClient, sql: string, args: unknown[] = []) => { await c.query("savepoint s"); const e = await c.query(sql, args).then(() => null, (x) => x as Error); await c.query("rollback to savepoint s"); return e?.message ?? "allowed"; };

describe("settings", () => {
  const CASES: [what: string, env: Record<string, string>, says: RegExp | null][] = [
    ["a server with nothing said is production", server(), null],
    ["staging runs as a built server", server({ APP_ENV: "staging" }), null],
    ["staging takes test keys", server({ APP_ENV: "staging", RAZORPAY_KEY_ID: "rzp_test_a", RAZORPAY_KEY_SECRET: "s", RAZORPAY_WEBHOOK_SECRET: "w" }), null],
    ["production refuses test keys", server({ APP_ENV: "production", RAZORPAY_KEY_ID: "rzp_test_a", RAZORPAY_KEY_SECRET: "s", RAZORPAY_WEBHOOK_SECRET: "w" }), /Razorpay test keys/],
    ["staging refuses live keys", server({ APP_ENV: "staging", RAZORPAY_KEY_ID: "rzp_live_a", RAZORPAY_KEY_SECRET: "s", RAZORPAY_WEBHOOK_SECRET: "w" }), /live Razorpay keys/],
    ["development refuses live keys", { NODE_ENV: "development", RAZORPAY_KEY_ID: "rzp_live_a", RAZORPAY_KEY_SECRET: "s", RAZORPAY_WEBHOOK_SECRET: "w" }, /live Razorpay keys/],
    ["production needs its own database named", (({ DATABASE_URL: _, ...rest }) => rest)(server()), /DATABASE_URL is required/],
    ["production refuses sample addresses", server({ ADMIN_EMAILS: "admin@campus.example" }), /sample addresses/],
    ["development settings can't claim production", { NODE_ENV: "development", APP_ENV: "production" }, /needs NODE_ENV=production/],
    ["a server can't claim development", server({ APP_ENV: "development" }), /can't be a development/],
    ["a typing mistake is caught", server({ APP_ENV: "prod" }), /APP_ENV must be/],
    ["skipping sign-in is refused on staging", server({ APP_ENV: "staging", AUTO_LOGIN: "a@campus.example" }), /AUTO_LOGIN/]];
  test("each environment starts only with its own settings", async () => {
    for (let i = 0; i < CASES.length; i += 4) await Promise.all(CASES.slice(i, i + 4).map(async ([what, env, says]) => { const r = await run("src/config.ts", env); if (says) { expect(r.code, what).not.toBe(0); expect(r.out, what).toMatch(says); } else expect(r.out, what).toBe(""); }));
  }, 60_000);
});

describe("the label inside the database", () => {
  test("is written by the first update, and can't be changed", async () => {
    expect(await labelOf(pool)).toBe("testing"); await migrate(); expect(await q(pool, "select name from environment")).toEqual([{ name: "testing" }]);
    for (const sql of ["update environment set name = 'production'", "delete from environment", "truncate environment"]) await expect(pool.query(sql)).rejects.toThrow();
    await expect(pool.query("insert into environment (one, name) values (false, 'production')")).rejects.toThrow();
  });
  test("stops a server or an update that belongs to another environment", async () => {
    await expect(checkDatabase(pool, "production")).rejects.toThrow(/testing database, but the settings say production/); await expect(refuseOthers(pool, "staging")).rejects.toThrow(/Nothing was changed/); await checkDatabase(pool, "testing");
    await asIf("production", async (c) => { for (const e of ["development", "testing", "staging"] as const) { await expect(checkDatabase(c, e)).rejects.toThrow(/production database/); await expect(refuseOthers(c, e)).rejects.toThrow(/production database/); } });
    await asIf(null, async (c) => { await expect(checkDatabase(c, "production")).rejects.toThrow(/no label/); await checkDatabase(c, "development"); });
  });
  test("a database with sample people in it can never become production", async () => {
    await asIf(null, async (c) => { await expect(label(c, "production")).rejects.toThrow(/holds sample data/); expect(await labelOf(c)).toBeUndefined(); });
  });
  test("production rejects anything marked as a sample, and still takes real people", async () => {
    await asIf("production", async (c) => {
      expect(await refused(c, "insert into users (email, name, ref_code, sample) values ('x@college-a.in', 'X', 'SAMPLEX1', true)")).toMatch(/not allowed in the production/);
      expect(await refused(c, "update users set sample = true")).toMatch(/not allowed in the production/); expect(await refused(c, "update brands set sample = true where false")).toBe("allowed");
      expect(await refused(c, "insert into campuses (slug, name, city, sample) values ('s', 'S', 'S', true)")).toMatch(/not allowed in the production/);
      expect(await refused(c, "insert into users (email, name, ref_code) values ('y@college-a.in', 'Y', 'REALY001')")).toBe("allowed");
    });
  });
});

test("the sample data never runs in production, and a real server can't be pointed at a test database", async () => {
  const before = await books();
  const [seed, other, start, update] = await Promise.all([run("src/seed.ts", server({ APP_ENV: "production" })), run("src/seed.ts", server({ APP_ENV: "staging" })), run("src/server.ts", server({ APP_ENV: "production", PORT: "4977" })), run("src/migrate.ts", server({ APP_ENV: "production" }))]);
  expect(seed.code).not.toBe(0); expect(seed.out).toMatch(/never runs in production/); expect(other.code).not.toBe(0); expect(other.out).toMatch(/testing database/);
  expect(start.code).not.toBe(0); expect(start.out).toMatch(/testing database, but the settings say production/); expect(update.code).not.toBe(0); expect(update.out).toMatch(/Nothing was changed/);
  expect(await books()).toEqual(before);
}, 60_000);
test("a production image holds no sample data", async () => {
  const p = JSON.parse(await readFile(path.join(api, "package.json"), "utf8")).scripts, docker = await readFile(path.join(api, "Dockerfile"), "utf8");
  expect(p.build).not.toContain("seed"); expect(p.start).not.toContain("seed"); expect(docker).toMatch(/if \[ "\$APP_ENV" = staging \]; then pnpm --filter @cashvapas\/api build:samples; fi/);
  expect(docker.match(/build:samples/g)).toHaveLength(1); expect(await readFile(path.join(api, "../../deploy/start.sh"), "utf8")).not.toMatch(/seed/);
});

test("dashboards count real records: returns out, money given back out, and only your own", async () => {
  const a = await shop(), b = await shop(), me = await login(), you = await login();
  expect((await b.owner.call("GET", "/v1/studio")).json().daily.reduce((t: number, d: any) => t + d.salesPaise + d.orders + d.clicks, 0)).toBe(0); // nothing yet is zero, not a sample
  const before = (await boss.call("GET", "/v1/admin/business")).json();
  await order(a, me, "A-1", 1000_00); await order(a, me, "A-2", 500_00); await order(a, you, "A-3", 300_00); await order(b, me, "B-1", 70_00);
  await refundOrder(a.brand, { orderId: "A-1", refundId: "R-1", amountPaise: 250_00 }); await reverseOrder(a.brand, "A-3");
  const s = (await a.owner.call("GET", "/v1/studio")).json(), today = s.daily.at(-1);
  expect(today).toMatchObject({ orders: 2, salesPaise: 1250_00, clicks: 3 }); expect(s.offers[0]).toMatchObject({ orders: 2, salesPaise: 1250_00 });
  expect((await b.owner.call("GET", "/v1/studio")).json().daily.at(-1)).toMatchObject({ orders: 1, salesPaise: 70_00, clicks: 1 });
  const after = (await boss.call("GET", "/v1/admin/business")).json(); expect(after.orders - before.orders).toBe(3); expect(after.salesPaise - before.salesPaise).toBe(1320_00);
  const own = (await q(pool, "select count(*) orders, sum(amount_paise - refunded_paise)::bigint sales, sum(platform_paise)::bigint fees from conversions where status <> 'reversed' and created_at > now() - interval '30 days'"))[0]; expect(after).toMatchObject({ orders: own.orders, salesPaise: own.sales, feesPaise: own.fees });
});
test("a founder's pages never hold another founder's records", async () => {
  const a = await shop(), b = await shop(), me = await login(); await order(a, me, "SECRET-A1", 400_00); await order(b, me, "OWN-B1", 100_00);
  const place = (await a.owner.call("POST", "/v1/studio/places", { name: "Gate of A" })).json(), ids = [a.brand, a.offer, a.owner.user.id, a.owner.email, a.name, "SECRET-A1", "Gate of A", ...(place.code ? [place.code] : [])], month = new Date().toISOString().slice(0, 7);
  for (const url of ["/v1/studio", "/v1/studio/orders", "/v1/studio/orders?q=SECRET-A1", "/v1/studio/customers?page=0", `/v1/studio/statement?month=${month}`, "/v1/studio/products", "/v1/studio/places", "/v1/studio/place-orders", "/v1/studio/team", "/v1/studio/topups", "/v1/studio/takeouts", "/v1/studio/connect"]) {
    const r = await b.owner.call("GET", url); expect(r.statusCode, url).toBe(200); for (const id of ids) expect(r.body.replace("?q=SECRET-A1", ""), `${url} shows ${id}`).not.toContain(id);
  }
  expect((await b.owner.call("POST", `/v1/studio/offers/${a.offer}/status`, { status: "paused" })).statusCode).toBeGreaterThanOrEqual(400); expect((await q(pool, "select status from offers where id = $1", [a.offer]))[0].status).toBe("live");
  for (const url of ["/v1/admin/queue", "/v1/admin/business", "/v1/admin/growth"]) expect((await b.owner.call("GET", url)).statusCode, url).toBe(403);
});

describe("the data report and the cleanup", () => {
  let real: Shop, fake: Shop, mixed: Shop, ada: Me, sam: Me;
  beforeAll(async () => {
    real = await shop(); fake = await shop("maker@mail.example", "https://fake.example"); mixed = await shop("mixed@mail.example", "https://mixed.example"); ada = await login(); sam = await login("sam@mail.example");
    await order(real, ada, "REAL-1", 200_00); await order(fake, sam, "FAKE-1", 300_00); await order(mixed, ada, "MIX-1", 100_00); await confirmDue();
  });
  test("the report changes nothing, and tells samples from real records", async () => {
    const before = await books(), r = await report(); expect(await books()).toEqual(before); expect(r.booksBalance).toBe(true); expect(r.environment).toBe("testing");
    const find = (s: Shop) => r.startups.find((x) => x.id === s.brand); expect(find(real)).toBeUndefined(); expect(find(fake)).toMatchObject({ verdict: "money", orders: 1 }); expect(find(mixed)).toMatchObject({ verdict: "real people", real: 1 });
    expect(r.people.some((x) => x.id === ada.user.id)).toBe(false); expect(r.people.find((x) => x.id === sam.user.id)).toMatchObject({ verdict: "money", orders: 1 }); expect(r.unsure.some((x) => x.id === mixed.brand)).toBe(true);
    const t = (name: string) => r.tables.find((x) => x.table === name)!; expect(t("conversions").mixed).toBeGreaterThan(0); expect(r.links.some((x) => x.from === "conversions" && x.to === "brands" && x.onDelete === "blocks deletion")).toBe(true);
    const all = await q(pool, "select table_name t from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'"); expect(r.tables).toHaveLength(all.length);
  });
  test("hiding keeps every row and every paisa, skips real people, and can be undone", async () => {
    const before = await books(), was = await q(pool, "select id, status, status_reason, status_at from brands order by id"), blocked = await q(pool, "select id, blocked_at, block_reason from users order by id"); clearFeedCache();
    const seen = async (s: Shop) => { clearFeedCache(); return (await app.inject(`/v1/offers?q=${encodeURIComponent(s.name)}`)).json().items.length; }; expect(await seen(fake)).toBe(1);
    const done = (await hide("Getting ready for launch", "x.dump", boss.user.id))!; expect(done.startups).toBeGreaterThan(0);
    expect(await books()).toEqual(before); expect([await seen(fake), await seen(real), await seen(mixed)]).toEqual([0, 1, 1]);
    expect((await sam.call("GET", "/v1/me")).json().user ?? null).toBeNull(); expect((await boss.call("GET", "/v1/admin/queue")).statusCode).toBe(200);
    expect(await hide("Getting ready for launch", "x.dump", boss.user.id)).toBeNull();
    expect(await putBack(done.batch, boss.user.id)).toMatchObject({ leftAlone: 0 }); await expect(putBack(done.batch, boss.user.id)).rejects.toThrow(/already/); await expect(putBack(99999, boss.user.id)).rejects.toThrow(/no batch/);
    expect(await books()).toEqual(before); expect(await q(pool, "select id, status, status_reason, status_at from brands order by id")).toEqual(was); expect(await q(pool, "select id, blocked_at, block_reason from users order by id")).toEqual(blocked); expect(await seen(fake)).toBe(1);
    expect((await q(pool, "select action from audit_log where action like 'samples.%' order by id")).map((x) => x.action)).toEqual(["samples.hidden", "samples.put_back"]);
  });
  test("undo leaves alone what somebody changed since", async () => {
    const done = (await hide("A second try at it", "x.dump", boss.user.id))!; await pool.query("update brands set status_reason = 'Reported by a shopper' where id = $1", [fake.brand]);
    expect(await putBack(done.batch, boss.user.id)).toMatchObject({ leftAlone: 1 }); expect((await q(pool, "select status from brands where id = $1", [fake.brand]))[0].status).toBe("suspended");
    await pool.query("update brands set status = 'approved', status_reason = null where id = $1", [fake.brand]);
  });
  test("the command needs a reason, a fresh backup, a name and a yes", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "cashvapas-")), file = path.join(dir, "b.dump"), old = path.join(dir, "old.dump"), env = { NODE_ENV: "test", APP_ENV: "testing", DATABASE_URL: process.env.DATABASE_URL! }, cli = (...a: string[]) => run("src/sample-data-run.ts", env, ...a), why = ["--reason", "Getting ready for launch"];
    await writeFile(file, "x".repeat(2000)); await writeFile(old, "x".repeat(2000)); await utimes(old, new Date(Date.now() - 3 * 86_400_000), new Date(Date.now() - 3 * 86_400_000));
    const before = await books(), [none, noBackup, stale, dry] = await Promise.all([cli("hide"), cli("hide", ...why), cli("hide", ...why, "--backup", old, "--yes"), cli("hide", ...why, "--backup", file)]), [noName, plain, bad] = await Promise.all([cli("hide", ...why, "--backup", file, "--yes"), cli(), cli("delete")]);
    for (const [r, says] of [[none, /Say why/], [noBackup, /Name a backup/], [stale, /from the last day/], [noName, /Say who you are/], [bad, /Use: nothing/]] as const) { expect(r.code).not.toBe(0); expect(r.out).toMatch(says); }
    expect(dry).toMatchObject({ code: 0, out: expect.stringContaining("Nothing is deleted") }); expect(plain.code).toBe(0); expect(plain.out).toMatch(/only read the database[\s\S]*Sample startups/); expect(plain.out).not.toMatch(/@|undefined|NaN/);
    expect(await books()).toEqual(before); expect(await q(pool, "select id from sample_batches where undone_at is null")).toEqual([]); await rm(dir, { recursive: true });
  }, 60_000);
  test("the cleanup holds no way to delete", async () => { for (const f of ["sample-data.ts", "sample-data-run.ts"]) expect(await readFile(path.join(api, "src", f), "utf8")).not.toMatch(/\b(delete from|truncate|drop (table|schema|database))\b/i); });
  test("the database itself refuses to lose a startup or a person with history", async () => {
    await expect(pool.query("delete from brands where id = $1", [fake.brand])).rejects.toThrow(/foreign key|append/i); await expect(pool.query("delete from users where id = $1", [sam.user.id])).rejects.toThrow(/foreign key|append/i); await expect(pool.query("delete from entries")).rejects.toThrow();
  });
});
