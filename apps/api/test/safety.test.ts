import { afterAll, beforeAll, expect, test } from "vitest";
import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app";
import { clearFeedCache } from "../src/feed-cache";
import { pool, q } from "../src/db";
import { balance } from "../src/ledger";
import { migrate } from "../src/migrate";
import { confirmDue, recordOrder } from "../src/rewards";

let app: FastifyInstance, boss: Me, n = 0;
beforeAll(async () => {
  if (!/test/.test(process.env.DATABASE_URL!)) throw new Error("refusing to wipe a database without 'test' in its name");
  await pool.query("drop schema public cascade; create schema public"); await migrate(); app = await buildApp(); boss = await login("admin@campus.example");
});
afterAll(async () => { await app.close(); await pool.end(); });
type Me = Awaited<ReturnType<typeof login>>;
async function login(email = `s${++n}@mail.example`) {
  const remoteAddress = `10.3.${++n >> 8}.${n & 255}`, { devCode, challengeId } = (await app.inject({ method: "POST", url: "/v1/auth/code", payload: { email }, remoteAddress })).json();
  const { user, token } = (await app.inject({ method: "POST", url: "/v1/auth/verify", payload: { challengeId, code: devCode }, headers: { "x-client": "mobile" }, remoteAddress })).json();
  return { user, email, call: (method: any, url: string, payload?: any) => app.inject({ method, url, payload, remoteAddress, headers: { authorization: `Bearer ${token}` } }) };
}
async function sound() {
  expect((await q(pool, "select coalesce(sum(amount_paise),0)::bigint s from entries"))[0].s).toBe(0);
  expect(await q(pool, "select a.id from accounts a left join entries e on e.account_id = a.id group by a.id having a.kind in ('user_pending','user_available','brand_funds','payout_clearing') and a.balance_paise <> coalesce(sum(e.amount_paise),0)")).toEqual([]);
}
/** 10% back, a 2% fee, and no wait for returns unless asked. */
async function shop(funds = 1000_00, o: { site?: string; cap?: number } = {}) {
  const site = o.site ?? "https://shop.example", owner = await login(), name = `Safe ${++n}`, brand = (await owner.call("POST", "/v1/studio/brand", { name, tagline: "A fine shop", category: "food", palette: 1, websiteUrl: site })).json().id as string;
  const offer = (await owner.call("POST", "/v1/studio/offers", OFFER({ landingUrl: `${site}/all`, orderCapPaise: o.cap ?? 1000_00 }))).json().id as string;
  await owner.call("POST", "/v1/studio/connect", { method: "manual", settings: { channel: "whatsapp", handle: "9811122233" } }); await pool.query("update connections set status = 'live', certified_at = now() where brand_id = $1", [brand]);
  await boss.call("POST", `/v1/admin/brands/${brand}/status`, { status: "approved" }); await boss.call("POST", `/v1/admin/offers/${offer}/status`, { status: "live" });
  if (funds) expect((await boss.call("POST", `/v1/admin/brands/${brand}/funds`, { amountPaise: funds, reference: `BANK ${++n}` })).statusCode).toBe(200);
  return { owner, brand, offer, name, slug: (await q(pool, "select slug from brands where id = $1", [brand]))[0].slug as string };
}
const OFFER = (more: object = {}) => ({ title: "Cashback on all", landingUrl: "https://shop.example/all", publicBps: 1000, memberBps: 1000, sharerBps: 0, orderCapPaise: 1000_00, holdDays: 0, budgetPaise: 50_000_00, ...more });
type Shop = Awaited<ReturnType<typeof shop>>;
const visit = async (s: Shop, who: Me, ref?: string) => (await who.call("POST", "/v1/clicks", { offerId: s.offer, ref })).json().code as string;
const sell = async (s: Shop, who: Me, amountPaise = 500_00) => { const r = await s.owner.call("POST", "/v1/studio/orders", { code: await visit(s, who), amountPaise }); expect(r.statusCode, r.body).toBe(200); return (await q(pool, "select * from conversions where brand_id = $1 order by created_at desc limit 1", [s.brand]))[0]; };
const funds = (s: Shop) => balance(pool, "brand_funds", s.brand);
const suspend = (s: Shop, reason?: string) => boss.call("POST", `/v1/admin/brands/${s.brand}/status`, { status: "suspended", reason });

test("suspending needs a reason, tells the owner, stops typed sales and holds cashback until we're done", async () => {
  const s = await shop(), me = await login(), code = await visit(s, me); await sell(s, me);
  expect((await suspend(s)).statusCode).toBe(400); expect((await suspend(s, "no")).statusCode).toBe(400); expect((await suspend(s, "Reported as a fake shop")).statusCode).toBe(200);
  expect((await s.owner.call("GET", "/v1/studio")).json().brand).toMatchObject({ status: "suspended", statusReason: "Reported as a fake shop" }); expect((await q(pool, "select data->>'why' why from events where type = 'brand.suspended' and user_id = $1", [s.owner.user.id]))).toEqual([{ why: "Reported as a fake shop" }]);
  expect((await s.owner.call("POST", "/v1/studio/orders", { code, amountPaise: 100_00 })).json().code).toBe("suspended"); await expect(recordOrder(s.brand, { clickId: (await q(pool, "select id from clicks where code = $1", [code]))[0].id, orderId: "x", amountPaise: 1 }, { source: "place" })).rejects.toMatchObject({ code: "suspended" });
  await confirmDue(); expect((await me.call("GET", "/v1/wallet")).json()).toMatchObject({ availablePaise: 0, pendingPaise: 50_00, conversions: [{ held: true }] }); expect((await s.owner.call("POST", "/v1/studio/takeouts", { key: randomUUID(), amountPaise: 100_00, upi: "ab@bank" })).json().code).toBe("suspended");
  await boss.call("POST", `/v1/admin/brands/${s.brand}/status`, { status: "approved" }); await confirmDue(); expect((await me.call("GET", "/v1/wallet")).json().availablePaise).toBe(50_00); await sound();
});
test("a shopper is only promised what the startup can pay, whatever its offer says", async () => {
  const s = await shop(60_00), me = await login(), seen = async () => { clearFeedCache(); return (await me.call("GET", `/v1/offers?q=${encodeURIComponent(s.name)}`)).json().items; };
  expect((await seen())[0].orderCapPaise).toBe(500_00); await sell(s, me, 900_00); expect(await funds(s)).toBe(0); expect(await seen()).toEqual([]); expect((await me.call("POST", "/v1/clicks", { offerId: s.offer })).statusCode).toBe(404);
  await boss.call("POST", `/v1/admin/brands/${s.brand}/funds`, { amountPaise: 500_00, reference: `BANK ${++n}` }); expect((await seen())[0].orderCapPaise).toBe(1000_00); await sound();
});
test("bills waiting at a stall can't all be promised the same money", async () => {
  const s = await shop(70_00, { site: "https://wa.me/919811122233" }), { code } = (await s.owner.call("POST", "/v1/studio/places", { name: "Gate" })).json(), people = await Promise.all(Array.from({ length: 6 }, () => login()));
  const rs = await Promise.all(people.map((p) => p.call("POST", `/v1/at/${code}/orders`, { offerId: s.offer, amountPaise: 250_00, key: randomUUID() }))); expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 200, 409, 409, 409, 409]); expect(rs.find((r) => r.statusCode === 409)!.json().code).toBe("no_room");
});
test("taking money out: once per request, never more than is free, and a refused one comes back", async () => {
  const s = await shop(1000_00), key = randomUUID(), ask = (amountPaise: number, k: string = randomUUID(), upi = "founder@bank") => s.owner.call("POST", "/v1/studio/takeouts", { key: k, amountPaise, upi });
  const other = await login(); expect((await other.call("POST", "/v1/studio/takeouts", { key, amountPaise: 100_00, upi: "x@bank" })).statusCode).toBe(404); expect((await ask(1000_01)).json().code).toBe("insufficient");
  const rs = await Promise.all([ask(600_00, key), ask(600_00, key), ask(600_00), ask(600_00), ask(600_00, key)]); expect(new Set(rs.filter((r) => r.statusCode === 200).map((r) => r.json().id)).size).toBe(1); expect(await funds(s)).toBe(400_00); expect((await ask(100_00)).json().code).toBe("waiting"); expect((await ask(500_00, (await q(pool, "select key from takeouts where brand_id = $1", [s.brand]))[0].key)).json().code).toBe("key_reused");
  const [{ id }] = (await boss.call("GET", "/v1/admin/money")).json().takeouts, settle = (b: object) => boss.call("POST", `/v1/admin/takeouts/${id}/settle`, b);
  const done = await Promise.all([1, 2, 3].map(() => settle({ status: "failed", reference: "Wrong UPI ID" }))); expect(done.filter((r) => r.statusCode === 200)).toHaveLength(1); expect(await funds(s)).toBe(1000_00);
  await ask(600_00); const [t] = (await boss.call("GET", "/v1/admin/money")).json().takeouts; await boss.call("POST", `/v1/admin/takeouts/${t.id}/settle`, { status: "paid", reference: "UTR12345" }); expect(await funds(s)).toBe(400_00); expect((await s.owner.call("GET", "/v1/studio/takeouts")).json()).toMatchObject({ sparePaise: 400_00, takeouts: [{ status: "paid" }, { status: "failed" }] }); await sound();
});
test("a new online payment can't leave, or unlock cashback, until the bank can't take it back", async () => {
  const s = await shop(0), me = await login(); await pool.query("insert into topups (brand_id, user_id, amount_paise, status, paid_at, payment_id) values ($1,$2,50000,'paid',now(),$3)", [s.brand, s.owner.user.id, randomUUID()]); await boss.call("POST", `/v1/admin/brands/${s.brand}/funds`, { amountPaise: 500_00, reference: `BANK ${++n}` });
  expect((await s.owner.call("GET", "/v1/studio/takeouts")).json()).toMatchObject({ sparePaise: 0, freshPaise: 500_00 }); await sell(s, me); await confirmDue(); expect((await me.call("GET", "/v1/wallet")).json()).toMatchObject({ pendingPaise: 50_00, availablePaise: 0 });
  await pool.query("update topups set paid_at = now() - interval '4 days' where brand_id = $1", [s.brand]); await confirmDue(); expect((await me.call("GET", "/v1/wallet")).json().availablePaise).toBe(50_00); await sound();
});
test("a large payment typed in by hand needs a second person, and is done once", async () => {
  const s = await shop(0), fund = (who: Me, reference: string) => who.call("POST", `/v1/admin/brands/${s.brand}/funds`, { amountPaise: 20_000_00, reference }), list = async (who: Me) => (await who.call("GET", "/v1/admin/money")).json().approvals, say = (who: Me, id: string, approve: boolean) => who.call("POST", `/v1/admin/approvals/${id}`, { approve });
  expect((await fund(boss, "ALONE 1")).json()).toEqual({ waiting: false }); expect(await funds(s)).toBe(20_000_00); expect((await q(pool, "select 1 from audit_log where action = 'approval.alone' and target = $1", [s.brand]))).toHaveLength(1); // nobody else to ask yet
  await boss.call("POST", "/v1/admin/team", { email: "two@team.example", level: "admin" }); const two = await login("two@team.example");
  expect((await fund(two, "BIG 1")).json()).toEqual({ waiting: true }); expect((await fund(two, "BIG 1")).json().code).toBe("already_asked"); expect(await funds(s)).toBe(20_000_00);
  const [a] = await list(two); expect(a).toMatchObject({ mine: true, kind: "brand.fund", who: s.name, reference: "BIG1" }); expect((await say(two, a.id, true)).json().code).toBe("same_person");
  const rs = await Promise.all([1, 2, 3, 4].map(() => say(boss, a.id, true))); expect(rs.filter((r) => r.statusCode === 200)).toHaveLength(1); expect(await funds(s)).toBe(40_000_00);
  await fund(two, "BIG 2"); const [b] = await list(boss); await say(boss, b.id, false); expect(await funds(s)).toBe(40_000_00); expect(await list(boss)).toEqual([]); await fund(two, "BIG 2"); const [c] = await list(two); await say(two, c.id, false); expect(await list(two)).toEqual([]); // taken back
  await s.owner.call("POST", "/v1/studio/takeouts", { key: randomUUID(), amountPaise: 15_000_00, upi: "ab@bank" }); const [t] = (await boss.call("GET", "/v1/admin/money")).json().takeouts; expect((await boss.call("POST", `/v1/admin/takeouts/${t.id}/settle`, { status: "paid", reference: "UTR999" })).json()).toEqual({ waiting: true });
  await say(two, (await list(two))[0].id, true); expect((await q(pool, "select status from takeouts where id = $1", [t.id]))[0].status).toBe("paid"); await sound();
});
test("an order our team already ruled on can't be refunded away, and returning your last order takes your review down", async () => {
  const s = await shop(), me = await login(), v = await sell(s, me); expect((await me.call("POST", `/v1/brands/${s.slug}/review`, { rating: 5, body: "Great" })).statusCode).toBe(200);
  await pool.query("update conversions set checked_at = now() where id = $1", [v.id]); const { refundOrder } = await import("../src/rewards"); await expect(refundOrder(s.brand, { orderId: v.external_id, refundId: "r1", amountPaise: 100_00 })).rejects.toMatchObject({ code: "checked" });
  await pool.query("update conversions set checked_at = null where id = $1", [v.id]); expect((await s.owner.call("POST", `/v1/studio/orders/${v.id}/cancel`, {})).statusCode).toBe(200); expect((await q(pool, "select rating_sum, rating_count from brands where id = $1", [s.brand]))[0]).toEqual({ rating_sum: 0, rating_count: 0 }); await sound();
});
test("nothing in the books or the records can be wiped, even by the database's owner", async () => {
  for (const t of ["entries", "journals", "audit_log", "order_events"]) await expect(pool.query(`truncate ${t} cascade`)).rejects.toThrow();
});
test("the team finds an order by code, number, person or startup, and sees every step", async () => {
  const s = await shop(1000_00, { site: "https://wa.me/919811122233" }), me = await login(), { code } = (await s.owner.call("POST", "/v1/studio/places", { name: "Main gate" })).json(), id = (await me.call("POST", `/v1/at/${code}/orders`, { offerId: s.offer, amountPaise: 300_00, key: randomUUID() })).json().id;
  await me.call("POST", `/v1/place-orders/${id}/paid`, { method: "upi", paymentRef: "412345678901" }); await s.owner.call("POST", `/v1/studio/place-orders/${id}/confirm`, { amountPaise: 300_00 }); await pool.query("update conversions set confirm_at = now() where brand_id = $1", [s.brand]); await confirmDue();
  const mine = (await me.call("GET", `/v1/place-orders/${id}`)).json(), find = async (x: string) => (await boss.call("GET", `/v1/admin/orders?q=${encodeURIComponent(x)}`)).json().orders;
  for (const x of [mine.code.toLowerCase(), me.email, s.name, "412345678901"]) expect(await find(x), x).toMatchObject([{ ref: mine.code, brandName: s.name, sale: "confirmed", atStall: true }]); expect((await find(mine.code))[0].who).not.toContain(me.email); expect(await find("zzzz-nothing")).toEqual([]); expect(await find("%%%")).toEqual([]);
  const o = (await boss.call("GET", `/v1/admin/orders/${(await find(mine.code))[0].id}`)).json(); expect(o).toMatchObject({ who: me.email, stall: { place: "Main gate", paymentRef: "412345678901" }, sales: [{ cashbackPaise: 30_00, feePaise: 6_00, status: "confirmed" }] });
  expect(o.steps[0]).toMatchObject({ what: "visit.scan", role: "customer" }); expect(o.steps.some((x: any) => x.role === "seller" && x.by === s.owner.email)).toBe(true); expect(o.steps.map((x: any) => x.what)).toEqual(expect.arrayContaining(["sale.recorded", "money.order", "money.confirm"]));
  expect(JSON.stringify((await q(pool, "select data from audit_log where action = 'orders.viewed'")))).not.toContain("mail.example"); expect((await me.call("GET", `/v1/admin/orders/${o.id}`)).statusCode).toBe(403);
});
test("products: only on the startup's own site, never another startup's, and gone when hidden or suspended", async () => {
  const s = await shop(), t = await shop(); for (const x of [s, t]) { await x.owner.call("POST", "/v1/studio/connect", { method: "api" }); await pool.query("update connections set status = 'live', certified_at = now() where brand_id = $1", [x.brand]); }
  const me = await login(), P = (more = {}) => ({ name: "Filter coffee", about: "250 g", kind: "product", pricePaise: 299_00, available: true, url: "https://shop.example/coffee?utm_source=x&size=250", photo: null, ...more }), add = (who: Me, p: object) => who.call("POST", "/v1/studio/products", p);
  expect((await add(s.owner, P({ url: "https://evil.example/x" }))).json().code).toBe("url"); expect((await add(s.owner, P({ pricePaise: 0 }))).statusCode).toBe(400); expect((await add(s.owner, P({ photo: "a".repeat(32) }))).json().code).toBe("photo"); expect((await add(me, P())).statusCode).toBe(404);
  const { id } = (await add(s.owner, P())).json(), get = async () => { clearFeedCache(); return (await me.call("GET", `/v1/products?q=filter&max=30000`)).json().items; };
  expect(await get()).toMatchObject([{ id, name: "Filter coffee", brand: { slug: s.slug }, offer: { publicBps: 1000 } }]); expect((await t.owner.call("POST", `/v1/studio/products/${id}`, P({ name: "Mine now" }))).statusCode).toBe(404); expect((await t.owner.call("POST", `/v1/studio/products/${id}/remove`, {})).statusCode).toBe(404);
  const go = new URL((await me.call("POST", "/v1/clicks", { offerId: s.offer, productId: id })).json().url); expect(go.origin + go.pathname).toBe("https://shop.example/coffee"); expect(go.searchParams.get("size")).toBe("250"); expect(go.searchParams.get("utm_source")).not.toBe("x"); expect(new URL((await me.call("POST", "/v1/clicks", { offerId: t.offer, productId: id })).json().url).pathname).toBe("/all");
  await s.owner.call("POST", `/v1/studio/products/${id}`, P({ available: false })); expect(await get()).toEqual([]); await s.owner.call("POST", `/v1/studio/products/${id}`, P());
  expect((await boss.call("POST", `/v1/admin/products/${id}/hide`, { reason: "x" })).statusCode).toBe(400); await boss.call("POST", `/v1/admin/products/${id}/hide`, { reason: "Not allowed here" }); expect(await get()).toEqual([]); expect((await me.call("GET", `/v1/products/${id}`)).statusCode).toBe(404); expect((await s.owner.call("GET", "/v1/studio/products")).json().products[0].hiddenReason).toBe("Not allowed here");
  await boss.call("POST", `/v1/admin/products/${id}/hide`, { reason: null }); expect(await get()).toHaveLength(1); await suspend(s, "Under review"); expect(await get()).toEqual([]);
});
test("a live startup's new name waits for us, the rest changes at once, and checks show exactly what we looked at", async () => {
  const s = await shop(), D = (more = {}) => ({ name: s.name, tagline: "An even finer shop", story: "Two friends", category: "fashion", palette: 2, websiteUrl: "https://shop.example", ...more }), edit = (b: object) => s.owner.call("POST", "/v1/studio/brand/details", b), page = async () => (await app.inject(`/v1/brands/${s.slug}`)).json();
  expect((await edit(D())).json()).toEqual({ waiting: false }); expect((await page()).brand).toMatchObject({ tagline: "An even finer shop", category: "fashion" });
  const check = (item: string, on = true, note = "On a call") => boss.call("POST", `/v1/admin/brands/${s.brand}/checks`, { item, on, note }); expect((await check("person", true, "Aadhaar 1234 5678 9012")).json().code).toBe("note"); expect((await check("person", true, "PAN ABCDE1234F")).json().code).toBe("note"); await check("person"); await check("contact"); await check("product"); await check("product", false);
  const seen = (await page()).checks; expect(seen.map((c: any) => c.item)).toEqual(["person", "contact"]); expect(JSON.stringify(seen)).not.toContain("call");
  expect((await edit(D({ name: "Brand New", websiteUrl: "https://new.example" }))).json()).toEqual({ waiting: true }); expect((await page()).brand.name).toBe(s.name); const p = async () => (await boss.call("GET", `/v1/admin/brands/${s.brand}/profile`)).json(), say = (b: object) => boss.call("POST", `/v1/admin/brands/${s.brand}/details`, b), { askedAt } = await p();
  await new Promise((r) => setTimeout(r, 5)); await edit(D({ name: "Sneaky Swap" })); expect((await say({ approve: true, askedAt })).json().code).toBe("changed"); await edit(D({ name: "Brand New", websiteUrl: "https://new.example" })); expect((await say({ approve: true, askedAt: (await p()).askedAt })).statusCode).toBe(200);
  expect((await page()).brand.name).toBe("Brand New"); expect((await page()).checks.map((c: any) => c.item)).toEqual(["person"]); // the link we opened is a different one now
});
test("a live offer's budget changes at once, but anything a shopper was promised is checked again", async () => {
  const s = await shop(), edit = (o: object) => s.owner.call("POST", `/v1/studio/offers/${s.offer}`, OFFER(o)), st = async () => (await q(pool, "select status, budget_paise b, public_bps p from offers where id = $1", [s.offer]))[0]; const me = await login(), code = await visit(s, me);
  expect((await edit({ budgetPaise: 60_000_00 })).json()).toEqual({ review: false }); expect(await st()).toEqual({ status: "live", b: 60_000_00, p: 1000 }); expect((await edit({ publicBps: 2000, memberBps: 2000, budgetPaise: 60_000_00 })).json()).toEqual({ review: true }); expect((await st()).status).toBe("review");
  await s.owner.call("POST", "/v1/studio/orders", { code, amountPaise: 500_00 }); expect((await me.call("GET", "/v1/wallet")).json().pendingPaise).toBe(50_00); // what they were shown
  expect((await edit({ budgetPaise: 50_00 })).statusCode).toBe(400); expect((await (await shop()).owner.call("POST", `/v1/studio/offers/${s.offer}`, OFFER())).statusCode).toBe(404);
});
test("customers are numbers, statements add up, and orders can be searched", async () => {
  const s = await shop(), a = await login(), b = await login(); await sell(s, a); await sell(s, a, 200_00); const v = await sell(s, b); await s.owner.call("POST", `/v1/studio/orders/${v.id}/cancel`, {}); await confirmDue();
  const c = await s.owner.call("GET", "/v1/studio/customers"); expect(c.json()).toMatchObject({ total: 1, repeat: 1, customers: [{ number: 1, orders: 2, spentPaise: 700_00 }] }); expect(c.body).not.toContain("mail.example");
  const month = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7), t = (await s.owner.call("GET", `/v1/studio/statement?month=${month}`)).json(); expect(t).toMatchObject({ openingPaise: 0, closingPaise: await funds(s), finalFeesPaise: 14_00 }); expect(t.lines.map((l: any) => l.kind)).toEqual(["fund", "order", "order", "order", "reverse"]); expect(t.openingPaise + t.lines.reduce((x: number, l: any) => x + l.paise, 0)).toBe(t.closingPaise); expect(t.lines[1]).toMatchObject({ paise: -60_00, feePaise: 10_00 });
  expect((await s.owner.call("GET", `/v1/studio/orders?q=${v.external_id.slice(0, 4).toLowerCase()}`)).json().orders.map((o: any) => o.id)).toContain(v.id); expect((await s.owner.call("GET", "/v1/studio/orders?q=%25")).json().orders).toEqual([]);
});
test("messages to us stay between that person and the team, and the answer reaches them", async () => {
  const s = await shop(), me = await login(), other = await login(), v = await sell(s, me), ask = (who: Me, b: object) => who.call("POST", "/v1/support", b); expect((await ask(other, { topic: "order", body: "Where is it?", conversionId: v.id })).statusCode).toBe(404);
  const { id } = (await ask(me, { topic: "order", body: "My cashback looks too low", conversionId: v.id })).json(); expect((await other.call("GET", `/v1/support/${id}`)).statusCode).toBe(404); expect((await other.call("POST", `/v1/support/${id}/reply`, { body: "let me in" })).statusCode).toBe(404);
  expect((await boss.call("GET", "/v1/admin/support")).json().tickets).toMatchObject([{ id, from: me.email, orderId: v.click_id }]); await boss.call("POST", `/v1/admin/support/${id}`, { body: "The cap is ₹1,000." }); const t = (await me.call("GET", `/v1/support/${id}`)).json(); expect(t.status).toBe("answered"); expect(t.messages.map((m: any) => m.fromTeam)).toEqual([false, true]); expect(JSON.stringify(t)).not.toContain("admin@campus");
  await me.call("POST", `/v1/support/${id}/reply`, { body: "Thank you!" }); expect((await me.call("GET", "/v1/profile")).json()).toMatchObject({ orders: 1, tickets: 1, answered: 0 }); const many = await Promise.all(Array.from({ length: 5 }, () => ask(me, { topic: "other", body: "Hello there" }))); expect(many.filter((r) => r.statusCode === 200)).toHaveLength(4);
});
test("sharing shows what it earned, and nothing about who bought", async () => {
  const me = await login(), friend = await login(), s = await shop(); await pool.query("update offers set sharer_bps = 500 where id = $1", [s.offer]);
  const code = await visit(s, friend, me.user.refCode); await s.owner.call("POST", "/v1/studio/orders", { code, amountPaise: 400_00 }); const r = await me.call("GET", "/v1/sharing"); expect(r.json()).toMatchObject({ visits: 1, orders: 1, pendingPaise: 20_00, earnedPaise: 0, startups: [{ open: true }] }); expect(r.body).not.toContain(friend.email); await sound();
});
