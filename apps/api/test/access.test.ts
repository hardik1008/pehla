import { afterAll, beforeAll, expect, test } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import type { FastifyInstance } from "fastify";
import { STAFF_LEVELS, type StaffCan, type StaffLevel } from "@cashvapas/shared";
import { buildApp } from "../src/app";
import { config } from "../src/config";
import { pool, q } from "../src/db";
import { balance } from "../src/ledger";
import { migrate } from "../src/migrate";

let app: FastifyInstance, boss: Me, ops: Me, admin: Me;
beforeAll(async () => {
  if (!/test/.test(process.env.DATABASE_URL!)) throw new Error("refusing to wipe a database without 'test' in its name");
  await pool.query("drop schema public cascade; create schema public");
  await migrate(); app = await buildApp();
  boss = await login("admin@campus.example");
  for (const [who, level] of [["ops@team.example", "operations"], ["adm@team.example", "admin"]]) expect((await boss.call("POST", "/v1/admin/team", { email: who, level })).statusCode).toBe(200);
  ops = await login("ops@team.example"); admin = await login("adm@team.example");
});
afterAll(async () => { await app.close(); await pool.end(); });
let n = 0;
type Me = Awaited<ReturnType<typeof login>>;
async function login(email = `p${++n}@mail.example`) {
  const remoteAddress = `10.1.${++n >> 8}.${n & 255}`, { devCode, challengeId } = (await app.inject({ method: "POST", url: "/v1/auth/code", payload: { email }, remoteAddress })).json();
  const { user, token } = (await app.inject({ method: "POST", url: "/v1/auth/verify", payload: { challengeId, code: devCode }, headers: { "x-client": "mobile" }, remoteAddress })).json();
  return { user, email, call: (method: any, url: string, payload?: any, headers = {}) => app.inject({ method, url, payload, remoteAddress, headers: { authorization: `Bearer ${token}`, ...headers } }) };
}
async function ledgerIsSound() {
  expect((await q(pool, "select coalesce(sum(amount_paise),0)::bigint s from entries"))[0].s).toBe(0);
  expect(await q(pool, `select a.id from accounts a left join entries e on e.account_id = a.id where a.kind in ('user_pending','user_available','brand_funds') group by a.id having a.balance_paise <> coalesce(sum(e.amount_paise),0)`)).toEqual([]);
  return true;
}
/** A startup that sells in person, approved, connected and funded through the real routes. Only the connection test is skipped. */
async function shop() {
  const owner = await login(), name = `Stall ${++n}`, brand = (await owner.call("POST", "/v1/studio/brand", { name, tagline: "A fine stall", category: "food", palette: 1, websiteUrl: "https://wa.me/919811122233" })).json().id as string;
  const offer = (await owner.call("POST", "/v1/studio/offers", { title: "Cashback on all", landingUrl: "https://wa.me/919811122233", publicBps: 1000, memberBps: 1000, sharerBps: 500, orderCapPaise: 1000_00, holdDays: 7, budgetPaise: 5000_00 })).json().id as string;
  expect((await owner.call("POST", "/v1/studio/connect", { method: "manual", settings: { channel: "whatsapp", handle: "9811122233" } })).statusCode).toBe(200);
  await pool.query("update connections set status = 'live', certified_at = now() where brand_id = $1", [brand]);
  return { owner, brand, offer, name, slug: (await q(pool, "select slug from brands where id = $1", [brand]))[0]!.slug as string };
}
async function open(s: Awaited<ReturnType<typeof shop>>) {
  await ops.call("POST", `/v1/admin/brands/${s.brand}/status`, { status: "approved" }); await ops.call("POST", `/v1/admin/offers/${s.offer}/status`, { status: "live" });
  expect((await admin.call("POST", `/v1/admin/brands/${s.brand}/funds`, { amountPaise: 1000_00, reference: `BANK ${++n}` })).statusCode).toBe(200); return s;
}
async function hire(s: { owner: Me }, who: Me) {
  expect((await s.owner.call("POST", "/v1/studio/team", { email: who.email })).statusCode).toBe(200);
  const [i] = (await who.call("GET", "/v1/studio")).json().invites; expect((await who.call("POST", `/v1/studio/invites/${i.id}`, { accept: true })).statusCode).toBe(200);
}
const visit = async (who: Me, offerId: string, ref?: string) => (await who.call("POST", "/v1/clicks", { offerId, ref })).json().code as string;
const listed = async (s: { name: string }) => (await boss.call("GET", `/v1/offers?q=${encodeURIComponent(s.name)}`)).json().items.length === 1;

/** Every address in the source, so a new route can't be forgotten here. */
const routes = readdirSync("src/routes").flatMap((f) => [...readFileSync(`src/routes/${f}`, "utf8").matchAll(/\w+\.(get|post|put|patch|delete)\(\s*"(\/v1\/(?:admin|studio)[^"]*)"/g)].map((m) => ({ method: m[1]!.toUpperCase(), url: m[2]!.replace(/:\w+/g, "00000000-0000-4000-8000-000000000000"), path: m[2]! })));
const NEEDS: Record<string, StaffCan | "any"> = {
  "GET /v1/admin/queue": "any", "POST /v1/admin/startups": "startups", "POST /v1/admin/brands/:id/status": "startups", "POST /v1/admin/offers/:id/status": "startups", "POST /v1/admin/drops/:id/status": "startups", "GET /v1/admin/brands/:id/connect": "startups", "GET /v1/admin/brands/:id/record": "startups", "POST /v1/admin/brands/:id/connect/test": "startups",
  "POST /v1/admin/missing/:id": "support", "POST /v1/admin/missing/:id/take": "support", "POST /v1/admin/support/:id/take": "support", "GET /v1/admin/risk": "support", "POST /v1/admin/risk/:id": "support", "POST /v1/admin/brands/:id/placement": "startups", "POST /v1/admin/reviews/:id/hide": "support", "GET /v1/admin/reviews": "support", "GET /v1/admin/people": "support", "POST /v1/admin/alerts/resolve": "support",
  "GET /v1/admin/deals": "deals", "POST /v1/admin/deals": "deals", "POST /v1/admin/deals/:id/publish": "deals", "POST /v1/admin/deals/:id/remove": "deals",
  "POST /v1/admin/brands/:id/funds": "money", "POST /v1/admin/payouts/:id/settle": "money", "POST /v1/admin/gifts/:id/settle": "money", "POST /v1/admin/payouts/pause": "money", "GET /v1/admin/export": "money",
  "POST /v1/admin/people/:id/block": "people", "GET /v1/admin/campuses": "settings", "POST /v1/admin/campuses": "settings", "POST /v1/admin/partners": "settings", "POST /v1/admin/partners/:id/rates": "settings",
  "GET /v1/admin/business": "reports", "GET /v1/admin/growth": "reports", "GET /v1/admin/activity": "activity", "GET /v1/admin/orders": "support", "GET /v1/admin/orders/:id": "support", "GET /v1/admin/support": "support", "GET /v1/admin/support/:id": "support", "POST /v1/admin/support/:id": "support",
  "GET /v1/admin/brands/:id/profile": "startups", "POST /v1/admin/brands/:id/checks": "startups", "POST /v1/admin/brands/:id/details": "startups", "POST /v1/admin/products/:id/hide": "startups",
  "GET /v1/admin/money": "money", "POST /v1/admin/approvals/:id": "money", "POST /v1/admin/takeouts/:id/settle": "money", "GET /v1/admin/system": "settings", "GET /v1/admin/team": "team", "POST /v1/admin/team": "team",
};
test("every admin address lets in only the roles that need it", async () => {
  const mine = routes.filter((r) => r.path.startsWith("/v1/admin")), s = await shop(), worker = await login(); await hire(s, worker);
  expect(mine.map((r) => `${r.method} ${r.path}`).sort()).toEqual(Object.keys(NEEDS).sort());
  for (const r of mine) {
    const need = NEEDS[`${r.method} ${r.path}`]!, body = r.method === "GET" ? undefined : {};
    expect((await app.inject({ method: r.method as any, url: r.url, payload: body })).statusCode, `signed out: ${r.path}`).toBe(401);
    for (const who of [s.owner, worker, await login()]) expect((await who.call(r.method, r.url, body)).json().code, `outsider: ${r.path}`).toBe("forbidden");
    for (const [level, who] of [["operations", ops], ["admin", admin], ["super", boss]] as [StaffLevel, Me][]) {
      const may = need === "any" || (STAFF_LEVELS[level].can as readonly string[]).includes(need), code = (await who.call(r.method, r.url, body)).json().code;
      may ? expect(["role", "forbidden"], `${level} should get ${r.path}`).not.toContain(code) : expect(code, `${level} must not get ${r.path}`).toBe("role");
    }
  }
}, 60_000);

test("operations can't see or move money, even through a page they can open", async () => {
  const s = await open(await shop()), q1 = (await ops.call("GET", "/v1/admin/queue")).json(); expect([q1.payouts, q1.gifts, q1.revenuePaise]).toEqual([[], [], 0]);
  const add = { email: `f${++n}@mail.example`, brand: { name: `New ${n}`, tagline: "Something new", category: "food", palette: 0, websiteUrl: "https://n.example" }, offer: { title: "Cashback on all", landingUrl: "https://n.example", publicBps: 1000, memberBps: 1000, sharerBps: 0, orderCapPaise: 1000_00, holdDays: 7, budgetPaise: 5000_00 } };
  expect((await ops.call("POST", "/v1/admin/startups", { ...add, funds: { amountPaise: 100_00, reference: "OPS 1" } })).json().code).toBe("role");
  expect((await ops.call("POST", "/v1/admin/startups", add)).statusCode).toBe(200);
  expect(await balance(pool, "brand_funds", s.brand)).toBe(1000_00);
});

test("only a super admin gives roles, and nobody can make a super admin", async () => {
  expect((await admin.call("POST", "/v1/admin/team", { email: "adm@team.example", level: "admin" })).json().code).toBe("role");
  expect((await boss.call("POST", "/v1/admin/team", { email: "x@team.example", level: "super" })).statusCode).toBe(400);
  expect((await boss.call("POST", "/v1/admin/team", { email: "admin@campus.example", level: null })).json().code).toBe("super");
  // Sending extra fields about yourself changes nothing.
  const p = await login(); await p.call("POST", "/v1/account/whatsapp", { on: true, staff: "admin", role: "admin" }); expect((await p.call("GET", "/v1/me")).json().user).toMatchObject({ role: "user", staff: null });
  expect((await boss.call("POST", "/v1/admin/people/" + ops.user.id + "/block", { on: true, reason: "Testing this" })).statusCode).toBe(404);
  const log = await q(pool, "select action, data from audit_log where target = $1", [ops.user.id]); expect(log).toEqual([{ action: "team.role", data: { level: "operations" } }]);
  await expect(pool.query("delete from audit_log")).rejects.toThrow("append-only");
});

test("someone taken off the team loses access at once, and super admins do when the server's list changes", async () => {
  const email = `t${++n}@team.example`; await boss.call("POST", "/v1/admin/team", { email, level: "admin" });
  const t = await login(email); expect((await t.call("GET", "/v1/admin/queue")).statusCode).toBe(200);
  await pool.query("update users set staff = null where email = $1", [email]); expect((await t.call("GET", "/v1/admin/queue")).json().code).toBe("forbidden"); // checked each time, not only at sign-in
  await pool.query("update users set staff = 'admin' where email = $1", [email]); await boss.call("POST", "/v1/admin/team", { email, level: null });
  expect((await t.call("GET", "/v1/admin/queue")).statusCode).toBe(401); expect((await (await login(email)).call("GET", "/v1/admin/queue")).json().code).toBe("forbidden");
  const list = config.ADMIN_EMAILS as string[], before = [...list]; list.length = 0;
  try { expect((await boss.call("GET", "/v1/admin/queue")).json().code).toBe("forbidden"); } finally { list.push(...before); }
  expect((await boss.call("GET", "/v1/admin/queue")).statusCode).toBe(200);
});

test("a long session from before joining the team doesn't carry over", async () => {
  const s = await login(); await pool.query("update users set staff = 'operations' where id = $1", [s.user.id]); expect((await s.call("GET", "/v1/admin/queue")).statusCode).toBe(200);
  await pool.query("update sessions set created_at = now() - interval '13 hours' where user_id = $1", [s.user.id]); expect((await s.call("GET", "/v1/me")).json().user).toBeNull();
});

test("an employee reaches sales and nothing else", async () => {
  const s = await open(await shop()), w = await login(); await hire(s, w);
  const ALLOWED = ["GET /v1/studio", "GET /v1/studio/orders", "POST /v1/studio/orders", "POST /v1/studio/orders/:id/cancel", "GET /v1/studio/place-orders", "POST /v1/studio/place-orders/:id/confirm", "POST /v1/studio/place-orders/:id/decline", "POST /v1/studio/place-orders/:id/return", "POST /v1/studio/place-orders/:id/handed", "GET /v1/studio/bills", "POST /v1/studio/bills", "GET /v1/studio/bills/:id", "POST /v1/studio/bills/:id/cancel", "GET /v1/studio/draft", "POST /v1/studio/draft", "GET /v1/studio/connect", "POST /v1/studio/team/leave", "POST /v1/studio/invites/:id", "POST /v1/studio/brand"];
  for (const r of routes.filter((r) => r.path.startsWith("/v1/studio") && !ALLOWED.includes(`${r.method} ${r.path}`))) {
    const photo = r.path === "/v1/studio/photos", x = await w.call(r.method, r.url, r.method === "GET" ? undefined : photo ? Buffer.from("x") : {}, photo ? { "content-type": "image/png" } : {}); expect(x.json().code, `${r.method} ${r.path}`).toBe("owner_only");
  }
  const home = (await w.call("GET", "/v1/studio")).json(); expect(home).toMatchObject({ brand: null, workplace: { name: s.name, slug: s.slug, manual: true }, offers: [], daily: [] }); expect((await w.call("GET", "/v1/studio/connect")).json()).toEqual({ connection: null });
  expect((await w.call("POST", "/v1/studio/brand", { name: "My own", tagline: "Side business", category: "food", palette: 1, websiteUrl: "https://o.example" })).json().code).toBe("works_elsewhere");
});

test("a sale an employee enters shows up for the shopper, the owner and the team, and a return undoes it everywhere", async () => {
  const s = await shop(), w = await login(), buyer = await login(); await hire(s, w);
  expect(await listed(s)).toBe(false); await open(s); expect(await listed(s)).toBe(true);
  const code = await visit(buyer, s.offer); expect((await w.call("POST", "/v1/studio/orders", { code, amountPaise: 500_00 })).json().status).toBe("pending");
  await Promise.all([1, 2, 3, 4].map(() => w.call("POST", "/v1/studio/orders", { code, amountPaise: 500_00 }))); // tapped again and again
  const order = async (who: Me) => (await who.call("GET", "/v1/studio/orders")).json().orders, mine = (await order(s.owner))[0], theirs = (await order(w))[0];
  expect(await order(s.owner)).toHaveLength(1); expect(mine).toMatchObject({ orderRef: code, amountPaise: 500_00, status: "pending", by: w.email }); expect(mine.costPaise).toBeGreaterThan(0); expect(theirs).toMatchObject({ orderRef: code, costPaise: null, by: null });
  const wallet = async () => (await buyer.call("GET", "/v1/wallet")).json(); expect((await wallet()).pendingPaise).toBe(50_00); expect((await wallet()).conversions[0]).toMatchObject({ brandName: s.name, status: "pending" });
  expect((await ops.call("GET", `/v1/admin/brands/${s.brand}/record`)).json()).toMatchObject({ orders: 1, returned: 0 });
  await Promise.all([1, 2, 3].map(() => w.call("POST", `/v1/studio/orders/${mine.id}/cancel`, {})));
  expect((await wallet()).pendingPaise).toBe(0); expect((await order(s.owner))[0].status).toBe("reversed"); expect((await ops.call("GET", `/v1/admin/brands/${s.brand}/record`)).json().returned).toBe(1); expect(await balance(pool, "brand_funds", s.brand)).toBe(1000_00); expect(await ledgerIsSound()).toBe(true);
  const did = (await s.owner.call("GET", "/v1/studio/team")).json().activity.map((a: any) => a.action); expect(did.filter((a: string) => a === "sale.added")).toHaveLength(1); expect(did.filter((a: string) => a === "sale.returned")).toHaveLength(1);
  await ops.call("POST", `/v1/admin/brands/${s.brand}/status`, { status: "suspended", reason: "Under review" }); expect(await listed(s)).toBe(false); expect((await s.owner.call("GET", "/v1/studio")).json().brand.status).toBe("suspended");
});

test("nobody reaches another startup, not even its employee", async () => {
  const a = await open(await shop()), b = await open(await shop()), w = await login(), buyer = await login(); await hire(a, w);
  const code = await visit(buyer, b.offer); expect((await w.call("POST", "/v1/studio/orders", { code, amountPaise: 100_00 })).statusCode).toBe(404);
  await b.owner.call("POST", "/v1/studio/orders", { code, amountPaise: 100_00 }); const [o] = (await b.owner.call("GET", "/v1/studio/orders")).json().orders;
  for (const who of [w, a.owner]) { expect((await who.call("GET", "/v1/studio/orders")).json().orders).toEqual([]); expect((await who.call("POST", `/v1/studio/orders/${o.id}/cancel`, {})).statusCode).toBe(404); }
  await hire(b, await login()); const [m] = (await b.owner.call("GET", "/v1/studio/team")).json().people; expect((await a.owner.call("POST", `/v1/studio/team/${m.id}/remove`, {})).statusCode).toBe(404); expect((await a.owner.call("GET", "/v1/studio/team")).json().people).toHaveLength(1);
});

test("employees earn nothing where they work, and can't enter their own purchase", async () => {
  const s = await open(await shop()), w = await login(), before = await visit(w, s.offer); await hire(s, w);
  expect((await w.call("POST", "/v1/studio/orders", { code: before, amountPaise: 100_00 })).json().code).toBe("own_code");
  const mine = await visit(w, s.offer), friend = await login(), shared = await visit(friend, s.offer, w.user.refCode);
  for (const code of [mine, shared]) expect((await s.owner.call("POST", "/v1/studio/orders", { code, amountPaise: 100_00 })).json().status).toBe("pending");
  expect(await balance(pool, "user_pending", w.user.id)).toBe(0); expect(await balance(pool, "user_pending", friend.user.id)).toBe(10_00);
  expect((await w.call("POST", `/v1/brands/${s.slug}/review`, { rating: 5, body: "Great" })).json().code).toBe("not_a_customer"); expect((await friend.call("POST", `/v1/brands/${s.slug}/review`, { rating: 5, body: "Great" })).statusCode).toBe(200);
  const startsAt = new Date(Date.now() + 500).toISOString(), d = (await s.owner.call("POST", "/v1/studio/drops", { offerId: s.offer, bps: 3000, slots: 5, startsAt, endsAt: new Date(Date.now() + 3600_000).toISOString() })).json().id; await ops.call("POST", `/v1/admin/drops/${d}/status`, { status: "approved" }); await pool.query("update drops set starts_at = now() - interval '1 second' where id = $1", [d]);
  expect((await w.call("POST", `/v1/drops/${d}/claim`, {})).json().code).toBe("own_brand"); expect(await ledgerIsSound()).toBe(true);
});

test("an invitation needs its own inbox, a yes, and only one startup", async () => {
  const a = await shop(), b = await shop(), w = await login(), other = await login();
  const ask = (s: typeof a, email: string) => s.owner.call("POST", "/v1/studio/team", { email });
  // The answer never says whether an address has an account.
  expect((await ask(a, w.email)).json()).toEqual((await ask(a, "nobody@mail.example")).json()); expect((await ask(a, w.email)).json().code).toBe("exists"); expect((await ask(a, a.owner.email)).json().code).toBe("self");
  expect((await w.call("GET", "/v1/studio/orders")).statusCode).toBe(404); // invited isn't in
  const [i] = (await w.call("GET", "/v1/studio")).json().invites; expect((await other.call("POST", `/v1/studio/invites/${i.id}`, { accept: true })).statusCode).toBe(404);
  await ask(b, w.email); const [, j] = (await w.call("GET", "/v1/studio")).json().invites;
  const both = await Promise.all([i, j].map((x: any) => w.call("POST", `/v1/studio/invites/${x.id}`, { accept: true }))); expect(both.map((r) => r.statusCode).sort()).toEqual([200, 409]);
  await ask(a, b.owner.email); const [k] = await q(pool, "select id from brand_members where email = $1", [b.owner.email]); expect((await b.owner.call("POST", `/v1/studio/invites/${k!.id}`, { accept: true })).json().code).toBe("has_startup");
  // The Cashvapas team and startups stay apart, from either side.
  expect((await boss.call("POST", "/v1/admin/team", { email: w.email, level: "operations" })).json().code).toBe("has_startup"); await ask(a, ops.email); const [o] = await q(pool, "select id from brand_members where email = $1", [ops.email]); expect((await ops.call("POST", `/v1/studio/invites/${o!.id}`, { accept: true })).json().code).toBe("staff"); expect((await ops.call("POST", "/v1/studio/brand", { name: "Mine", tagline: "My own shop", category: "food", palette: 1, websiteUrl: "https://m.example" })).json().code).toBe("staff");
});

test("removing, leaving and deleting an account all end access, and keep the record", async () => {
  const s = await open(await shop()), one = await login(), two = await login(), three = await login(); for (const w of [one, two, three]) await hire(s, w);
  const code = await visit(await login(), s.offer); await three.call("POST", "/v1/studio/orders", { code, amountPaise: 100_00 });
  const m = (await s.owner.call("GET", "/v1/studio/team")).json().people.find((p: any) => p.email === one.email); await s.owner.call("POST", `/v1/studio/team/${m.id}/remove`, {}); await two.call("POST", "/v1/studio/team/leave", {}); expect((await three.call("POST", "/v1/account/delete", { lose: 0 })).statusCode).toBe(200);
  for (const w of [one, two]) { expect((await w.call("GET", "/v1/studio/orders")).statusCode).toBe(404); expect((await w.call("GET", "/v1/studio")).json().workplace).toBeNull(); }
  const team = (await s.owner.call("GET", "/v1/studio/team")).json(); expect(team.people).toEqual([]); expect(team.activity.find((a: any) => a.action === "sale.added").who).toBe("Deleted account");
  await expect(pool.query("update brand_activity set action = 'sale.added'")).rejects.toThrow("append-only"); await expect(pool.query("delete from brand_activity")).rejects.toThrow("append-only");
});

test("signing out ends the session everywhere it was used", async () => { const s = await shop(); expect((await s.owner.call("POST", "/v1/auth/logout", {})).statusCode).toBe(200); expect((await s.owner.call("GET", "/v1/studio")).statusCode).toBe(401); });
