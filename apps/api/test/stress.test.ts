import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createHmac, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import type { FastifyInstance } from "fastify";
import sharp from "sharp";
import { buildApp } from "../src/app";
import { signBody } from "../src/crypto";
import { pool, q } from "../src/db";
import { releaseExpiredClaims } from "../src/drops";
import { deliverInApp } from "../src/events";
import { migrate } from "../src/migrate";
import { settleOverdue } from "../src/missing";
import { confirmDue } from "../src/rewards";

let app: FastifyInstance, n = 0;
beforeAll(async () => {
  if (!/test/.test(process.env.DATABASE_URL!)) throw new Error("refusing to wipe a database without 'test' in its name");
  await pool.query("drop schema public cascade; create schema public"); await migrate();
  app = await buildApp(); admin = await login("admin@campus.example");
});
afterAll(async () => { await app.close(); await pool.end(); });
async function login(email = `s${++n}@mail.example`) {
  const remoteAddress = `10.${2 + (n >> 16)}.${(n >> 8) & 255}.${n & 255}`, ask = (url: string, payload: object) => app.inject({ method: "POST", url, payload, remoteAddress, headers: { "x-client": "mobile" } });
  const c = (await ask("/v1/auth/code", { email })).json(), r = (await ask("/v1/auth/verify", { challengeId: c.challengeId, code: c.devCode })).json();
  return { user: r.user, call: (method: any, url: string, payload?: any, headers = {}) => app.inject({ method, url, payload, remoteAddress, headers: { authorization: `Bearer ${r.token}`, ...headers } }) };
}
type Me = Awaited<ReturnType<typeof login>>;
type Shop = { founder: Me; brandId: string; offerId: string; secret: string };
let admin: Me, s: Shop;
const OFFER = { title: "Cashback on all", landingUrl: "https://b.example/shop", publicBps: 1000, memberBps: 1000, sharerBps: 500, orderCapPaise: 1000_00, holdDays: 7, budgetPaise: 1e10 };
const SECRET = "shpss_a_long_shared_secret";
async function open(method = "api", funds = 100_000_00): Promise<Shop> {
  const founder = await login();
  const brandId = (await founder.call("POST", "/v1/studio/brand", { name: `Shop ${n}`, tagline: "A fine thing", category: "food", palette: 1, websiteUrl: "https://b.example" })).json().id;
  const offerId = (await founder.call("POST", "/v1/studio/offers", OFFER)).json().id;
  const secret = (await founder.call("POST", "/v1/studio/connect", method === "shopify" || method === "woocommerce" ? { method, secret: SECRET } : method === "manual" ? { method, settings: { channel: "instagram", handle: "shop" } } : { method })).json().secret ?? SECRET;
  await pool.query("update connections set status = 'live', certified_at = now() where brand_id = $1", [brandId]);
  await admin.call("POST", `/v1/admin/brands/${brandId}/status`, { status: "approved" }); await admin.call("POST", `/v1/admin/offers/${offerId}/status`, { status: "live" });
  await admin.call("POST", `/v1/admin/brands/${brandId}/funds`, { amountPaise: funds, reference: `UTR-${brandId}` });
  return { founder, brandId, offerId, secret };
}
beforeEach(async () => { s = await open(); });
const visit = async (me: Me, ref?: string, shop = s) => new URL((await me.call("POST", "/v1/clicks", { offerId: shop.offerId, ref })).json().url).searchParams.get("cashvapas_click")!;
function api(url: string, body: object, shop = s) {
  const payload = JSON.stringify(body), ts = String(Math.floor(Date.now() / 1000));
  return app.inject({ method: "POST", url, payload, remoteAddress: "10.200.0.1", headers: { "content-type": "application/json", "x-cashvapas-brand": shop.brandId, "x-cashvapas-timestamp": ts, "x-cashvapas-signature": signBody(shop.secret, ts, payload) } });
}
const shopify = (topic: string, body: object) => { const payload = JSON.stringify(body); return app.inject({ method: "POST", url: `/v1/hooks/${s.brandId}`, payload, headers: { "content-type": "application/json", "x-shopify-topic": topic, "x-shopify-hmac-sha256": createHmac("sha256", s.secret).update(payload).digest("base64") } }); };
const paid = (id: number, click: string, rupees = "500.00") => shopify("orders/paid", { id, currency: "INR", subtotal_price: rupees, landing_site: `/?cashvapas_click=${click}` });
const refund = (id: number, refundId: number, rupees: number) => shopify("refunds/create", { id: refundId, order_id: id, refund_line_items: [{ subtotal: rupees }] });
const woo = (body: object) => { const payload = JSON.stringify(body); return app.inject({ method: "POST", url: `/v1/hooks/${s.brandId}`, payload, headers: { "content-type": "application/json", "x-wc-webhook-topic": "order.updated", "x-wc-webhook-signature": createHmac("sha256", s.secret).update(payload).digest("base64") } }); };
const pending = async (m: Me) => (await m.call("GET", "/v1/wallet")).json().pendingPaise;

/** Everything that must be true of the money, however rough the ride. */
async function sound() {
  const none = async (sql: string) => expect(await q(pool, sql)).toEqual([]);
  expect((await q(pool, "select coalesce(sum(amount_paise),0)::bigint s from entries"))[0].s).toBe(0);
  await none("select a.id from accounts a left join entries e on e.account_id = a.id where a.kind in ('user_pending','user_available','brand_funds') group by a.id having a.balance_paise <> coalesce(sum(e.amount_paise),0)");
  await none("select id from accounts where kind like 'user%' and balance_paise < 0");
  await none(`with owed as (select id, sum(p) p from (select user_id id, cashback_paise p from conversions where status = 'pending' union all select sharer_id, sharer_paise from conversions where status = 'pending') x where id is not null group by 1)
    select coalesce(o.id, a.owner_id) from owed o full join (select * from accounts where kind = 'user_pending') a on a.owner_id = o.id where coalesce(o.p,0) <> coalesce(a.balance_paise,0)`);
  await none("select o.id from offers o left join conversions v on v.offer_id = o.id and v.status <> 'reversed' group by o.id having o.spent_paise <> coalesce(sum(v.cashback_paise + v.sharer_paise + v.platform_paise),0)");
  await none("select d.id from drops d left join claims c on c.drop_id = d.id and c.status in ('held','ordered') group by d.id having d.taken <> count(c.id)");
  await none("select b.id from brands b left join customers c on c.brand_id = b.id group by b.id having b.customers <> count(c.user_id) or coalesce(max(c.number),0) <> count(c.user_id)");
  await none("select b.id from brands b left join reviews r on r.brand_id = b.id and not r.hidden group by b.id having b.rating_count <> count(r.id) or b.rating_sum <> coalesce(sum(r.rating),0)");
}

test("random nonsense sent to every address is refused, never a crash", async () => {
  const dir = new URL("../src/routes/", import.meta.url), src = readdirSync(dir).map((f) => readFileSync(new URL(f, dir), "utf8")).join("\n");
  const routes = [...src.matchAll(/\b(?:app|photos)\.(get|post)\("(\/[^"]+)"/g)].map((m) => ({ method: m[1]!.toUpperCase(), url: m[2]! })).filter((r) => !/logout|account\/delete/.test(r.url));
  routes.push({ method: "POST", url: "/v1/postback/:id" }, { method: "GET", url: "/v1/postback/:id" });
  expect(routes.length).toBeGreaterThan(65);
  const slug = (await q(pool, "select slug from brands where id = $1", [s.brandId]))[0].slug, me = await login(), click = await visit(me);
  const good: Record<string, unknown> = { ...OFFER, offerId: s.offerId, ref: "abc", email: "x@mail.example", challengeId: randomUUID(), code: "123456", on: true, topic: "cashback", kind: "expo", token: "ExpoPushToken[abc]", amountPaise: 100_00, upi: "me@bank", name: "Name", tagline: "A fine thing", story: "", category: "food", palette: 1, websiteUrl: "https://b.example",
    status: "approved", bps: 5000, slots: 10, startsAt: new Date(Date.now() + 1e8).toISOString(), endsAt: new Date(Date.now() + 2e8).toISOString(), method: "api", settings: {}, secret: "12345678", approve: false, reason: "Because of this", reply: "Thanks!", ids: [], rating: 5, body: "Nice", clickId: click, orderRef: "A1", reference: "UTR12345", id: randomUUID(), response: { id: "x" }, lose: 0, coupon: "HELLO", creditPaise: 5, template: "https://n.example/?a={click}", q: "abc", sort: "new", cursor: Buffer.from(JSON.stringify([5, randomUUID()])).toString("base64url") };
  const nasty: unknown[] = ["\u0000", "a\u0000bcdef", "\ud800abcdef", "x".repeat(20_000), "", " ", "'; drop table users; --", "%_\\", "९९९", "🫠".repeat(20), -1, 0, 1.5, 1e308, 9007199254740991, 9007199254740993, "1e999", null, true, [], [null], {}, { toString: 1 }, "0001-01-01T00:00:00Z", "275760-01-01T00:00:00Z", "https://", "https://\u0000", "https://[::1]/", 7000, "live", "rejected", "cancelled"];
  let seed = 7; const pick = <T,>(a: T[]) => a[(seed = (seed * 48271) % 2147483647) % a.length]!;
  const crashes = new Set<string>(), keys = Object.keys(good);
  for (const r of routes) await Promise.all(Array.from({ length: 60 }, async (_, i) => {
    const who = r.url.includes("admin") ? admin : r.url.includes("studio") ? s.founder : me;
    const used = keys.filter((k) => src.includes(k)), body: any = { ...good }, k = pick(used);
    if (i) body[k] = pick(nasty); if (i % 5 === 0) body[pick(used)] = pick(nasty);
    if (r.url.endsWith("/code")) for (const x of keys) if (x !== "email" && x !== "phone") delete body[x];
    const wild = i % 4 === 3, url = r.url.replace(":slug", wild ? encodeURIComponent(pick(["\u0000", "%", "a'b", "é", "x".repeat(79)])) : slug).replace(":id", wild ? encodeURIComponent(pick(["\u0000", "..", "1", "null"])) : r.url.includes("offers") ? s.offerId : r.url.includes("brands") || r.url.includes("hooks") || r.url.includes("postback") ? s.brandId : randomUUID());
    const query = r.method === "GET" ? `?${Object.entries(body).map(([a, b]) => `${a}=${encodeURIComponent(String(typeof b === "string" ? (b.slice(0, 500) as any).toWellFormed() : JSON.stringify(b)))}`).join("&")}${i % 7 === 0 ? "&q=1&q=2&sort[]=1&cursor=x" : ""}` : "";
    const whole = i % 9 === 8 ? pick<any>([null, [], "text", 5, '{"__proto__":{"a":1}}', undefined]) : body;
    const res = await who.call(r.method, url + query, r.method === "GET" ? undefined : typeof whole === "object" ? whole : String(whole), r.method === "GET" || typeof whole === "object" ? { "idempotency-key": randomUUID() } : { "content-type": pick(["application/json", "text/plain", "application/x-www-form-urlencoded", "image/png"]) });
    if (res.statusCode >= 500) crashes.add(`${r.method} ${r.url} ${k}=${JSON.stringify(body[k])?.slice(0, 40)} → ${res.statusCode}`);
  }));
  expect([...crashes]).toEqual([]); await sound();
  n++; admin = await login("admin@campus.example"); // all that used up the last address's share of requests for the minute
}, 90_000);
test("a store that signs bad data can't break anything", async () => {
  const click = await visit(await login());
  for (const orderId of ["a\u0000b", "\ud800", "🫠".repeat(25)]) expect((await api("/v1/orders", { clickId: click, orderId, amountPaise: 5 })).statusCode).toBeLessThan(500);
  s = await open("shopify"); const c2 = await visit(await login());
  for (const amount of ["90071992547409.91", "1e400", "-5", "NaN", null]) expect((await paid(1, c2, amount as string)).json().status).toBe("rejected");
  for (const o of [null, 5, [], { id: null }, { id: {}, currency: "INR", note_attributes: 5 }, { id: 1, currency: "INR", note_attributes: [null] }]) expect((await shopify("orders/paid", o as object)).statusCode).toBeLessThan(500);
  await sound();
});
test("made-up sign-in tokens don't get around the limits", async () => {
  const hit = (url: string, payload: object, i: number) => app.inject({ method: "POST", url, payload, remoteAddress: "10.99.0.1", headers: { authorization: `Bearer made-up-${i}` } });
  let refused = 0;
  for (let b = 0; b < 32; b++) refused += (await Promise.all(Array.from({ length: 100 }, (_, i) => hit("/v1/clicks", { offerId: "x" }, b * 100 + i)))).filter((r) => r.statusCode === 429).length;
  expect(refused).toBeGreaterThan(0);
});
test("an offer that gives away too much is refused with a reason", async () => {
  const r = await s.founder.call("POST", "/v1/studio/offers", { ...OFFER, memberBps: 7000, sharerBps: 7000 });
  expect(r.statusCode).toBe(400); expect(r.json().message).toMatch(/90%/);
  expect((await s.founder.call("POST", "/v1/studio/offers", { ...OFFER, endsAt: "2020-01-01T00:00:00Z" })).statusCode).toBe(400);
});
test("a drop can't come back on top of the one that replaced it", async () => {
  const at = (h: number) => new Date(Date.now() + h * 3600_000).toISOString(), make = () => s.founder.call("POST", "/v1/studio/drops", { offerId: s.offerId, bps: 3000, slots: 5, startsAt: at(1), endsAt: at(2) });
  const a = (await make()).json().id, set = (id: string, status: string) => admin.call("POST", `/v1/admin/drops/${id}/status`, { status, ...(status === "rejected" && { reason: "Too soon after the last one" }) });
  await set(a, "rejected"); expect((await make()).statusCode).toBe(200); expect((await set(a, "approved")).statusCode).toBe(409);
});
test("a refund or cancellation that overtakes its order still counts", async () => {
  s = await open("shopify"); const me = await login();
  await refund(1, 11, 200); await refund(1, 11, 200); await paid(1, await visit(me)); expect(await pending(me)).toBe(30_00);
  await shopify("orders/cancelled", { id: 2 }); await paid(2, await visit(me)); expect(await pending(me)).toBe(30_00);
  for (let i = 0; i < 12; i++) { const c = await visit(me); await Promise.all([paid(50 + i, c), refund(50 + i, 500 + i, 500), paid(50 + i, c)]); }
  expect(await pending(me)).toBe(30_00); await sound();
  // In WooCommerce a failed payment that is tried again is normal, and the later message wins.
  s = await open("woocommerce"); const o = { id: 9, currency: "INR", total: "500", meta_data: [{ key: "cashvapas_click", value: await visit(me) }] };
  await woo({ ...o, status: "failed", date_modified_gmt: "2026-01-01T10:00:00" }); await woo({ ...o, status: "processing", date_modified_gmt: "2026-01-01T10:05:00" });
  expect(await pending(me)).toBe(80_00); await sound();
});
test("an order approved as missing isn't paid again when the store finds it", async () => {
  s = await open("shopify"); const me = await login(), click = await visit(me);
  // The shopper knows it as #1001. Shopify calls it 5550001.
  await me.call("POST", "/v1/missing", { clickId: click, orderRef: "#1001", amountPaise: 500_00 }); await pool.query("update missing_orders set decide_by = now()"); await settleOverdue(); expect(await pending(me)).toBe(0);
  await admin.call("POST", `/v1/admin/missing/${(await q(pool, "select id from missing_orders where click_id = $1", [click]))[0].id}`, { approve: true, code: "payment_seen" });
  expect(await pending(me)).toBe(50_00); await paid(5550001, click); await paid(5550001, click); expect(await pending(me)).toBe(50_00);
  await refund(5550001, 1, 500); expect(await pending(me)).toBe(0); // and the store can still send it back
  // The other way round: already paid under Shopify's number, then reported under the shopper's.
  const c2 = await visit(me); await paid(5550002, c2); expect((await me.call("POST", "/v1/missing", { clickId: c2, orderRef: "#1002", amountPaise: 500_00 })).statusCode).toBe(409);
  // A different amount could be a second order, so a person looks at it.
  expect((await me.call("POST", "/v1/missing", { clickId: c2, orderRef: "#1003", amountPaise: 499_00 })).statusCode).toBe(200); await pool.query("update missing_orders set decide_by = now()"); await settleOverdue();
  expect((await q(pool, "select status from missing_orders where order_ref = '#1003'"))[0].status).toBe("escalated"); expect(await pending(me)).toBe(50_00); await sound();
});
test("one bank transfer is credited once, however its reference is typed", async () => {
  const fund = (reference: string) => admin.call("POST", `/v1/admin/brands/${s.brandId}/funds`, { amountPaise: 100_00, reference });
  expect((await fund("Hdfc 0012ab")).statusCode).toBe(200); for (const r of ["HDFC0012AB", "hdfc 0012 ab", " HDFC 0012AB "]) expect((await fund(r)).statusCode).toBe(409);
});
test("a chat seller can fix an amount typed wrong", async () => {
  s = await open("manual"); const me = await login(), type = async (amountPaise: number) => s.founder.call("POST", "/v1/studio/orders", { code, amountPaise });
  await me.call("POST", "/v1/clicks", { offerId: s.offerId }); const [{ code }] = await q(pool, "select code from clicks where user_id = $1", [me.user.id]);
  await type(50_00); const [{ id }] = await q(pool, "select id from conversions where brand_id = $1", [s.brandId]);
  await s.founder.call("POST", `/v1/studio/orders/${id}/cancel`, {}); expect((await type(500_00)).statusCode).toBe(200); expect((await type(500_00)).statusCode).toBe(200);
  expect(await pending(me)).toBe(50_00); await sound();
});
test("tiny orders at the same moment still give each buyer their own number", async () => {
  const people = await Promise.all(Array.from({ length: 12 }, () => login())), clicks = await Promise.all(people.map((p) => visit(p)));
  await Promise.all(clicks.map((c, i) => api("/v1/orders", { clickId: c, orderId: `t${i}`, amountPaise: 5 })));
  expect((await q(pool, "select count(*) n, max(number) m from customers where brand_id = $1", [s.brandId]))[0]).toEqual({ n: 12, m: 12 }); await sound();
});
test("photos: arranging while uploading loses none, and a removed one is really gone", async () => {
  const img = (r: number) => sharp({ create: { width: 420, height: 420, channels: 3, background: { r, g: 9, b: 9 } } }).png().toBuffer(), put = async (r: number) => (await s.founder.call("POST", "/v1/studio/photos", await img(r), { "content-type": "image/png" })).json().id;
  const a = await put(10), b = await put(60); const [added] = await Promise.all([put(110), put(160), ...Array.from({ length: 10 }, () => s.founder.call("POST", "/v1/studio/photos/arrange", { ids: [b, a] }))]);
  const photos = async () => (await q(pool, "select photos from brands where id = $1", [s.brandId]))[0].photos;
  expect(await photos()).toHaveLength(4); expect((await s.founder.call("POST", "/v1/studio/photos/arrange", { ids: (await photos()).filter((p: string) => p !== added), remove: added })).statusCode).toBe(200);
  expect((await app.inject(`/v1/images/${added}`)).statusCode).toBe(404); expect((await app.inject(`/v1/images/${a}`)).statusCode).toBe(200);
});
test("hiding a review while it is being rewritten never jams", async () => {
  const me = await login(); await api("/v1/orders", { clickId: await visit(me), orderId: "r", amountPaise: 500_00 }); const [{ slug }] = await q(pool, "select slug from brands where id = $1", [s.brandId]);
  for (let i = 0; i < 25; i++) {
    await me.call("POST", `/v1/brands/${slug}/review`, { rating: 5 }); const [{ id }] = await q(pool, "select id from reviews where brand_id = $1", [s.brandId]);
    const rs = await Promise.all([admin.call("POST", `/v1/admin/reviews/${id}/hide`, {}), ...[1, 2, 3].map((rating) => me.call("POST", `/v1/brands/${slug}/review`, { rating }))]);
    expect(rs.filter((r) => r.statusCode >= 500)).toEqual([]); await sound(); await pool.query("delete from reviews"); await pool.query("update brands set rating_sum = 0, rating_count = 0");
  }
});
/** Retries hide deadlocks, but each one costs a second. The database counts them. */
const deadlocks = async () => { await new Promise((r) => setTimeout(r, 1200)); return (await q(pool, "select deadlocks::int n from pg_stat_database where datname = current_database()"))[0].n as number; };
test("reporting and approving a missing order while it is being recorded never jams", async () => {
  const before = await deadlocks(), me = await login(), clickId = await visit(me), hold = await pool.connect();
  try {
    // Keep the startup's funds locked, so the order stops halfway while the rest happens.
    await hold.query("begin"); await hold.query("select 1 from accounts where kind = 'brand_funds' and owner_id = $1 for update", [s.brandId]);
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), order = api("/v1/orders", { clickId, orderId: "w1", amountPaise: 500_00 }); await wait(200);
    const report = me.call("POST", "/v1/missing", { clickId, orderRef: "#w2", amountPaise: 900_00 }); await wait(200);
    const [m] = await q(pool, "select id from missing_orders where click_id = $1", [clickId]), decide = m && s.founder.call("POST", `/v1/studio/missing/${m.id}`, { approve: true }); await wait(200);
    await hold.query("commit"); for (const r of await Promise.all([order, report, decide])) expect(r?.statusCode ?? 200).toBeLessThan(500);
  } finally { hold.release(); }
  await sound(); expect(await deadlocks() - before).toBe(0);
});
test("one refund sent for two orders at once counts once", async () => {
  const me = await login(), ids = ["d1", "d2"]; for (const orderId of ids) await api("/v1/orders", { clickId: await visit(me), orderId, amountPaise: 500_00 });
  const [{ id }] = await q(pool, "select id from conversions where external_id = 'd2' and brand_id = $1", [s.brandId]), hold = await pool.connect();
  try {
    // Both have checked that the refund is new before either is saved.
    await hold.query("begin"); await hold.query("insert into refunds (brand_id, refund_id, conversion_id, amount_paise) values ($1,'same',$2,10000)", [s.brandId, id]);
    const r = api("/v1/orders/refund", { orderId: "d1", refundId: "same", amountPaise: 100_00 }); await new Promise((ok) => setTimeout(ok, 200)); await hold.query("commit"); expect((await r).statusCode).toBe(200);
  } finally { hold.release(); }
  expect(await pending(me)).toBe(100_00); await sound();
});
test("many first releases at once never jam", async () => {
  const before = await deadlocks();
  for (let i = 0; i < 6; i++) {
    const people = await Promise.all(Array.from({ length: 12 }, () => login()));
    await Promise.all(people.map(async (p, k) => api("/v1/orders", { clickId: await visit(p, people[(k + 5) % 12]!.user.refCode), orderId: `f${i}-${k}`, amountPaise: 500_00 })));
    await pool.query("update conversions set confirm_at = now() where status = 'pending'"); await Promise.all(Array.from({ length: 6 }, () => confirmDue(3)));
  }
  await sound(); expect(await deadlocks() - before).toBe(0);
}, 30_000);
// An order can come due just after a release job has started. These hold the job at exact moments, to force what luck would need days for.
const stuck = async (n: number) => { for (let i = 0; i < 25; i++) { if ((await q(pool, "select count(*) n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'"))[0].n >= n) return; await new Promise((r) => setTimeout(r, 100)); } };
async function lateArrivals(orders: (buyers: Me[]) => Me[]) {
  await pool.query("update conversions set confirm_at = now() + interval '9 days' where status = 'pending'");
  const before = await deadlocks(), [decoy, ...buyers] = await Promise.all([login(), login(), login()]);
  buyers.sort((a, b) => (a.user.id < b.user.id ? -1 : 1));
  const list = [decoy!, ...orders(buyers)], tag = randomUUID().slice(0, 8), ids: string[] = [];
  for (const [i, me] of list.entries()) { await api("/v1/orders", { clickId: await visit(me), orderId: `${tag}-${i}`, amountPaise: 500_00 }); ids.push((await q(pool, "select id from conversions where external_id = $1", [`${tag}-${i}`]))[0].id); }
  const due = (from: number, to: number) => pool.query("update conversions v set confirm_at = now() - interval '1 hour' + x.n * interval '1 minute' from unnest($1::uuid[]) with ordinality x(id, n) where v.id = x.id", [ids.slice(from, to)]);
  const wallet = await pool.connect(), journal = await pool.connect();
  try {
    await wallet.query("begin"); await wallet.query("insert into accounts (kind, owner_id) values ('user_available', $1)", [decoy!.user.id]);
    await due(0, 1); const first = confirmDue(); await stuck(1); // the job has looked for missing wallets, and waits for this one
    return { ids, before, due, first, wallet, journal, sum: async () => {
      while (await confirmDue());
      expect(await q(pool, "select distinct status from conversions where id = any($1::uuid[])", [ids])).toEqual([{ status: "confirmed" }]);
      for (const me of new Set(list)) expect((await me.call("GET", "/v1/wallet")).json()).toMatchObject({ pendingPaise: 0, availablePaise: 50_00 * list.filter((x) => x === me).length });
      await sound(); expect(await deadlocks() - before).toBe(0);
    } };
  } catch (e) { wallet.release(true); journal.release(true); throw e; }
}
test("two release jobs making the same new wallets never jam", async () => {
  const t = await lateArrivals(([low, high]) => [high!, low!]);
  try {
    await t.journal.query("begin"); await t.journal.query("insert into journals (ref) values ($1)", [`confirm:${t.ids[2]}`]);
    await t.due(1, 3); await t.wallet.query("commit"); await stuck(1); // stopped between the two people
    const second = confirmDue(); await stuck(2); await t.journal.query("rollback"); await Promise.all([t.first, second]);
  } finally { t.wallet.release(); t.journal.release(); }
  await t.sum();
});
test("two release jobs paying the same person never jam", async () => {
  const t = await lateArrivals(([a]) => [a!, a!]);
  try {
    await t.journal.query("begin"); await t.journal.query("insert into journals (ref) values ($1)", [`confirm:${t.ids[1]}`]);
    await t.due(1, 2); await t.wallet.query("commit"); await stuck(1);
    await t.due(2, 3); const second = confirmDue(); await stuck(2); await t.journal.query("rollback"); await Promise.all([t.first, second]);
  } finally { t.wallet.release(); t.journal.release(); }
  await t.sum();
});
test("money chaos: thousands of clashing actions, and every paisa still adds up", async () => {
  admin = await login("admin@campus.example"); // from a fresh address, so the earlier tests don't use up its limit
  const shops = [s, await open("api", 300_00), await open("api", 5_000_00)], people = await Promise.all(Array.from({ length: 40 }, () => login()));
  for (const x of shops) { const at = (m: number) => new Date(Date.now() + m * 60_000).toISOString(); const d = (await x.founder.call("POST", "/v1/studio/drops", { offerId: x.offerId, bps: 4000, slots: 8, startsAt: at(0), endsAt: at(600) })).json().id; await admin.call("POST", `/v1/admin/drops/${d}/status`, { status: "approved" }); (x as any).drop = d; }
  const rnd = (k: number) => Math.floor(Math.random() * k), one = <T,>(a: T[]) => a[rnd(a.length)]!;
  const seen: { shop: Shop; me: Me; click: string }[] = [], orders: { shop: Shop; id: string }[] = [], codes: Record<string, number> = {};
  const note = (what: string, r: { statusCode: number; body: string }) => { codes[r.statusCode] = (codes[r.statusCode] ?? 0) + 1; if (r.statusCode >= 500) throw new Error(`${what}: ${r.statusCode} ${r.body}`); };
  const acts: [number, () => Promise<unknown>][] = [
    [5, async () => { const me = one(people), shop = one(shops), r = await me.call("POST", rnd(3) ? "/v1/clicks" : `/v1/drops/${(shop as any).drop}/claim`, { offerId: shop.offerId, ref: rnd(2) ? one(people).user.refCode : undefined }); note("visit", r); const click = r.statusCode === 200 && new URL(r.json().url).searchParams.get("cashvapas_click"); if (click) seen.push({ shop, me, click }); }],
    [6, async () => { if (!seen.length) return; const v = one(seen), id = rnd(4) || !orders.length ? `o${rnd(1e9)}` : one(orders).id, amountPaise = 1 + rnd(3000_00); orders.push({ shop: v.shop, id }); (await Promise.all([1, 2].map(() => api("/v1/orders", { clickId: v.click, orderId: id, amountPaise }, v.shop)))).forEach((r) => note("order", r)); }],
    [3, async () => { if (!orders.length) return; const o = one(orders); note("refund", await api("/v1/orders/refund", { orderId: o.id, refundId: `r${rnd(300)}`, amountPaise: 1 + rnd(1000_00) }, o.shop)); }],
    [2, async () => { if (!orders.length) return; const o = one(orders); note("cancel", await api("/v1/orders/reverse", { orderId: o.id }, o.shop)); }],
    [2, async () => { if (!seen.length) return; const v = one(seen); note("missing", await v.me.call("POST", "/v1/missing", { clickId: v.click, orderRef: rnd(2) && orders.length ? one(orders).id : `m${rnd(1e6)}`, amountPaise: 1 + rnd(2000_00) })); }],
    [1, async () => { const shop = one(shops), { missing } = (await shop.founder.call("GET", "/v1/studio/orders")).json(); if (missing.length) note("decide", await shop.founder.call("POST", `/v1/studio/missing/${one<any>(missing).id}`, rnd(3) ? { approve: true, code: "payment_seen" } : { approve: false, code: "no_payment", reason: "No such order here" })); }],
    [2, async () => { const me = one(people), key = randomUUID(); (await Promise.all([1, 2].map(() => me.call("POST", "/v1/payouts", { amountPaise: 100_00 + rnd(50_00), upi: "me@bank" }, { "idempotency-key": key })))).forEach((r) => note("withdraw", r)); }],
    [1, async () => { const r = await admin.call("GET", "/v1/admin/queue"); note("queue", r); const { payouts = [] } = r.json(); if (r.statusCode !== 200) throw new Error(`queue: ${r.statusCode} ${r.body}`); if (payouts.length) note("settle", await admin.call("POST", `/v1/admin/payouts/${one<any>(payouts).id}/settle`, { status: one(["paid", "failed"]), reference: `REF${rnd(1e9)}` })); }],
    [1, async () => note("fund", await admin.call("POST", `/v1/admin/brands/${one(shops).brandId}/funds`, { amountPaise: 1 + rnd(500_00), reference: `F${rnd(50)}xxxx` }))],
    [1, async () => { await pool.query("update conversions set confirm_at = now() where id in (select id from conversions where status = 'pending' and random() < 0.3 for update skip locked)"); await Promise.all([confirmDue(), confirmDue()]); }],
    [1, async () => { await pool.query("update claims set expires_at = now() - interval '1 hour' where id in (select id from claims where status = 'held' and random() < 0.3 for update skip locked)"); await Promise.all([releaseExpiredClaims(), releaseExpiredClaims()]); }],
    [1, async () => { await pool.query("update missing_orders set decide_by = now() where id in (select id from missing_orders where random() < 0.3 for update skip locked)"); await Promise.all([settleOverdue(), settleOverdue(), deliverInApp()]); }],
  ];
  const before = await deadlocks();
  const bag = acts.flatMap(([w, f]) => Array<typeof f>(w).fill(f));
  await Promise.all(Array.from({ length: 30 }, async () => { for (let i = 0; i < 100; i++) await one(bag)(); }));
  expect(orders.length).toBeGreaterThan(400); expect(codes[200]).toBeGreaterThan(400); await sound();
  expect(await deadlocks() - before).toBe(0);
}, 90_000);
test("overlapping drops sent at once leave one, and none of them hang", async () => {
  for (let round = 0; round < 5; round++) {
    const at = Date.now() + (40 + round * 2) * 864e5, start = Date.now(), body = { offerId: s.offerId, bps: 6000, slots: 5, startsAt: new Date(at).toISOString(), endsAt: new Date(at + 36e5).toISOString() };
    const all = await Promise.all(Array.from({ length: 60 }, () => s.founder.call("POST", "/v1/studio/drops", body)));
    expect(all.map((r) => r.statusCode).sort()).toEqual([200, ...Array(59).fill(409)]); expect(Date.now() - start).toBeLessThan(4000);
  }
});
