import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createHmac } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { FastifyInstance } from "fastify";
import sharp from "sharp";
import { buildApp } from "../src/app";
import { ADAPTERS, detect } from "../src/connect/adapters";
import { checkHealth, checkLink } from "../src/connect/engine";
import { isPublicIp, safeFetch } from "../src/connect/safe-fetch";
import { signBody } from "../src/crypto";
import { pool, q } from "../src/db";
import { migrate } from "../src/migrate";
import { deliverWhatsapp } from "../src/events";
import { askChatBuyers, settleOverdue, watchSellers } from "../src/missing";
import { confirmDue } from "../src/rewards";
import { clearFeedCache } from "../src/feed-cache";

let app: FastifyInstance, site: http.Server, SITE: string, page: (req: http.IncomingMessage, res: http.ServerResponse) => void;
const ok = (_: any, res: http.ServerResponse) => { res.end("<html>Shop</html>"); };
beforeAll(async () => {
  if (!/test/.test(process.env.DATABASE_URL!)) throw new Error("refusing to wipe a database without 'test' in its name");
  await pool.query("drop schema public cascade; create schema public"); await migrate();
  app = await buildApp(); admin = await login("admin@campus.example");
  site = http.createServer((a, b) => page(a, b)).listen(0, "127.0.0.1"); await new Promise((r) => site.once("listening", r));
  SITE = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
});
afterAll(async () => { await app.close(); await pool.end(); site.close(); });
let n = 0;
async function login(email = `u${++n}@mail.example`) {
  const remoteAddress = `10.1.${n >> 8}.${n & 255}`, ask = (url: string, payload: object) => app.inject({ method: "POST", url, payload, remoteAddress, headers: { "x-client": "mobile" } });
  const c = (await ask("/v1/auth/code", { email })).json(), r = (await ask("/v1/auth/verify", { challengeId: c.challengeId, code: c.devCode })).json();
  return { user: r.user, call: async (method: any, url: string, payload?: any, headers = {}) => app.inject({ method, url, payload, remoteAddress, headers: { authorization: `Bearer ${r.token}`, ...headers } }) };
}
type Me = Awaited<ReturnType<typeof login>>;
let admin: Me, founder: Me, brandId: string, slug: string, offerId: string;
beforeEach(async () => {
  page = ok; founder = await login();
  brandId = (await founder.call("POST", "/v1/studio/brand", { name: `Shop ${n}`, tagline: "A fine thing", category: "food", palette: 1, websiteUrl: `${SITE}/` })).json().id;
  slug = (await q(pool, "select slug from brands where id = $1", [brandId]))[0].slug;
  offerId = (await founder.call("POST", "/v1/studio/offers", { title: "Cashback on all", landingUrl: `${SITE}/shop?x=1`, publicBps: 1000, memberBps: 1000, sharerBps: 0, orderCapPaise: 1000_00, holdDays: 7, budgetPaise: 5000_00 })).json().id;
  await admin.call("POST", `/v1/admin/brands/${brandId}/status`, { status: "approved" });
  await admin.call("POST", `/v1/admin/brands/${brandId}/funds`, { amountPaise: 1000_00, reference: `UTR-${brandId}` });
});
const SECRET = "shpss_a_long_shared_secret";
const steps = async () => Object.fromEntries((await founder.call("GET", "/v1/studio/connect")).json().connection.steps.map((s: any) => [s.id, s.done]));
const state = async () => (await q(pool, "select status, problem_kind, fail_streak from connections where brand_id = $1", [brandId]))[0];
const goLive = () => admin.call("POST", `/v1/admin/offers/${offerId}/status`, { status: "live" });
const connect = (method: string, extra: object = {}) => founder.call("POST", "/v1/studio/connect", { method, ...extra });
const clickIn = (url: string) => new URL(url).searchParams.get("cashvapas_click")!;
const testLink = async () => (await founder.call("POST", "/v1/studio/connect/test", {})).json();
const shop = async (who: Me) => (await who.call("POST", "/v1/clicks", { offerId })).json();
const shopify = (topic: string, body: object, secret = SECRET) => { const payload = JSON.stringify(body); return app.inject({ method: "POST", url: `/v1/hooks/${brandId}`, payload, headers: { "content-type": "application/json", "x-shopify-topic": topic, "x-shopify-hmac-sha256": createHmac("sha256", secret).update(payload).digest("base64") } }); };
const paid = (id: number, click: string, rupees = "500.00") => shopify("orders/paid", { id, currency: "INR", subtotal_price: rupees, total_price: "580.00", landing_site: `/shop?x=1&cashvapas_click=${click}&utm_source=cashvapas`, note_attributes: [], email: "private@buyer.example" });
async function certifyShopify() {
  await connect("shopify", { secret: SECRET }); const t = clickIn((await testLink()).url);
  await paid(900 + n, t); await shopify("orders/cancelled", { id: 900 + n }); await goLive(); clearFeedCache();
}
const pending = async (m: Me) => (await m.call("GET", "/v1/wallet")).json().pendingPaise;
async function ledgerIsSound() {
  expect((await q(pool, "select coalesce(sum(amount_paise),0)::bigint s from entries"))[0].s).toBe(0);
  expect(await q(pool, `select a.id from accounts a left join entries e on e.account_id = a.id where a.kind in ('user_pending','user_available','brand_funds') group by a.id having a.balance_paise <> coalesce(sum(e.amount_paise),0)`)).toEqual([]);
  // What people are owed for open orders is exactly what the open orders say.
  expect((await q(pool, "select (select coalesce(sum(balance_paise),0) from accounts where kind = 'user_pending')::bigint - (select coalesce(sum(case when user_id is null then 0 else cashback_paise end + case when sharer_id is null then 0 else sharer_paise end),0) from conversions where status = 'pending')::bigint as d"))[0].d).toBe(0);
}

test("no store reaches shoppers before it passes every step", async () => {
  expect((await goLive()).json().code).toBe("not_connected");
  const { secret } = (await connect("api")).json(), t = await testLink(), click = clickIn(t.url);
  expect(await steps()).toEqual({ link: true, order: false, repeat: false, return: false });
  const send = (path: string, body: object, s = secret) => { const payload = JSON.stringify(body), ts = String(Math.floor(Date.now() / 1000)); return app.inject({ method: "POST", url: path, payload, headers: { "content-type": "application/json", "x-cashvapas-brand": brandId, "x-cashvapas-timestamp": ts, "x-cashvapas-signature": signBody(s, ts, payload) } }); };
  const order = { clickId: click, orderId: "T1", amountPaise: 100_00 };
  expect((await send("/v1/orders", order, "wrong")).statusCode).toBe(401);
  expect((await send("/v1/orders", order)).json().status).toBe("test");
  expect((await send("/v1/orders", { ...order, amountPaise: 5 })).statusCode).toBe(400); // a changed amount isn't a safe repeat
  expect(await steps()).toMatchObject({ order: true, repeat: false });
  await send("/v1/orders", order); expect((await state()).status).toBe("setup"); expect((await goLive()).statusCode).toBe(409);
  await send("/v1/orders/reverse", { orderId: "T1" }); expect((await state()).status).toBe("live");
  expect((await goLive()).statusCode).toBe(200);
  // The test left no trace in money, customers or statistics.
  expect(await q(pool, "select 1 from conversions where brand_id = $1", [brandId])).toHaveLength(0);
  expect((await founder.call("GET", "/v1/studio")).json()).toMatchObject({ brand: { fundsPaise: 1000_00, customers: 0 }, offers: [{ clicks: 0 }] });
});
test("changing the connection sends the store back to certification", async () => {
  await certifyShopify(); expect((await state()).status).toBe("live");
  const me = await login(); expect((await me.call("POST", "/v1/clicks", { offerId })).statusCode).toBe(200);
  await connect("woocommerce");
  expect((await state()).status).toBe("setup"); expect((await me.call("POST", "/v1/clicks", { offerId })).statusCode).toBe(404);
});
test("Shopify: only signed orders count, on goods only, however often they're sent", async () => {
  await certifyShopify(); const me = await login(), { url } = await shop(me), click = clickIn(url);
  expect(url).toContain("x=1"); expect(url).toContain("utm_source=cashvapas");
  const body = { id: 1, currency: "INR", subtotal_price: "500.00", landing_site: `/?cashvapas_click=${click}` };
  expect((await shopify("orders/paid", body, "forged-secret")).statusCode).toBe(401);
  expect((await app.inject({ method: "POST", url: `/v1/hooks/${brandId}`, payload: body })).statusCode).toBe(401);
  await Promise.all(Array.from({ length: 8 }, () => paid(1, click)));
  expect(await pending(me)).toBe(50_00);
  expect((await shopify("orders/paid", { ...body, id: 2, currency: "USD" })).json().status).toBe("ignored");
  expect((await shopify("orders/paid", { ...body, id: 3, landing_site: "/" })).json().status).toBe("ignored"); // not our shopper
  expect((await shopify("products/update", { id: 4 })).json().status).toBe("ignored");
  // The cart attribute wins over the landing page, and nonsense in it is ignored.
  const second = clickIn((await shop(me)).url);
  await shopify("orders/paid", { ...body, id: 5, note_attributes: [{ name: "cashvapas_click", value: second }] });
  expect((await q(pool, "select click_id from conversions where brand_id = $1 and external_id = '5'", [brandId]))[0].click_id).toBe(second);
  // Buyer details never reach our records.
  expect(JSON.stringify(await q(pool, "select * from inbound where brand_id = $1", [brandId]))).not.toContain("private@");
  await ledgerIsSound();
});
test("part refunds shrink cashback exactly once, and a full one cancels it", async () => {
  await certifyShopify(); const me = await login(); await paid(1, clickIn((await shop(me)).url), "1500.00");
  expect(await pending(me)).toBe(100_00); // capped at ₹1,000
  const refund = (id: number, rupees: number) => shopify("refunds/create", { id, order_id: 1, refund_line_items: [{ subtotal: rupees }] });
  await Promise.all([refund(71, 300), refund(71, 300), refund(71, 300)]); expect(await pending(me)).toBe(100_00); // ₹1,200 kept is still over the cap
  await refund(72, 700); expect(await pending(me)).toBe(50_00);
  expect((await shopify("refunds/create", { id: 73, order_id: 1, refund_line_items: [] })).json().status).toBe("ignored"); // delivery only
  await ledgerIsSound();
  await refund(74, 9999); expect(await pending(me)).toBe(0); await shopify("orders/cancelled", { id: 1 }); expect(await pending(me)).toBe(0);
  expect((await q(pool, "select balance_paise b from accounts where kind = 'brand_funds' and owner_id = $1", [brandId]))[0].b).toBe(1000_00);
  await ledgerIsSound();
});
test("WooCommerce: attribution, delivery charges, refunds listed on the order", async () => {
  const { secret } = (await connect("woocommerce")).json(), t = clickIn((await testLink()).url);
  const send = (o: object, topic = "order.updated") => { const payload = JSON.stringify(o); return app.inject({ method: "POST", url: `/v1/hooks/${brandId}`, payload, headers: { "content-type": "application/json", "x-wc-webhook-topic": topic, "x-wc-webhook-signature": createHmac("sha256", secret).update(payload).digest("base64") } }); };
  const order = (id: number, click: string, over = {}) => ({ id, status: "processing", currency: "INR", total: "560.00", shipping_total: "50.00", shipping_tax: "10.00", refunds: [], meta_data: [{ key: "_wc_order_attribution_session_entry", value: `${SITE}/shop?cashvapas_click=${click}` }], ...over });
  expect((await app.inject({ method: "POST", url: `/v1/hooks/${brandId}`, payload: "webhook_id=12", headers: { "content-type": "application/x-www-form-urlencoded" } })).statusCode).toBe(200); // the hello when a webhook is saved
  await send(order(1, t)); await send(order(1, t, { status: "cancelled" })); expect((await state()).status).toBe("live"); await goLive();
  const me = await login(), click = clickIn((await shop(me)).url);
  expect((await send(order(2, click, { status: "pending" }))).json().status).toBe("ignored"); expect(await pending(me)).toBe(0);
  await send(order(2, click)); await send(order(2, click, { status: "completed" })); expect(await pending(me)).toBe(50_00);
  const back = (list: object[]) => send(order(2, click, { refunds: list }));
  await back([{ id: 9, total: "-100.00" }]); await back([{ id: 9, total: "-100.00" }]); expect(await pending(me)).toBe(40_00);
  await back([{ id: 9, total: "-100.00" }, { id: 10, total: "-50.00" }, { id: 11, total: "-50.00" }]); expect(await pending(me)).toBe(30_00); // two at once
  await send(order(2, click, { status: "refunded" })); expect(await pending(me)).toBe(0); await ledgerIsSound();
});
test("partner stores: redirect through a network, wait for its money, never pay out before it arrives", async () => {
  const p = { name: "Big Store", tagline: "Everything, delivered", category: "tech", websiteUrl: "https://big.example/", creditPaise: 5000_00, template: "https://track.example/c?a=7&sub1={click}&u={url}", click: "s1", order: "oid", amount: "sale", publicBps: 500, holdDays: 30 };
  expect((await founder.call("POST", "/v1/admin/partners", p)).statusCode).toBe(403); expect((await connect("network", { settings: p })).statusCode).toBe(400);
  for (const template of ["https://track.example/c", "http://track.example/{click}", "https://{click}.example/", "javascript:{click}"]) expect((await admin.call("POST", "/v1/admin/partners", { ...p, template })).statusCode).toBe(400);
  const { id, secret } = (await admin.call("POST", "/v1/admin/partners", p)).json(), [o] = await q(pool, "select id from offers where brand_id = $1", [id]), me = await login();
  const go = () => me.call("POST", "/v1/clicks", { offerId: o.id }), post = (x: Record<string, string>, token = secret) => app.inject(`/v1/postback/${id}?${new URLSearchParams({ token, ...x })}`);
  expect((await go()).statusCode).toBe(404);
  const t = new URL((await admin.call("POST", `/v1/admin/brands/${id}/connect/test`, {})).json().url); expect((await post({ s1: t.searchParams.get("sub1")!, oid: "T", sale: "10" })).json().status).toBe("test");
  const out = new URL((await go()).json().url), sub = out.searchParams.get("sub1")!; expect(out.origin).toBe("https://track.example"); expect(out.searchParams.get("u")).toBe("https://big.example/");
  expect((await post({ s1: sub, oid: "A", sale: "2000.50" }, "guess")).statusCode).toBe(401);
  await post({ s1: sub, oid: "A", sale: "2000.50", status: "pending" }); await post({ s1: sub, oid: "A", sale: "2000.50", status: "approved" }); expect(await pending(me)).toBe(100_02);
  expect((await post({ s1: sub, oid: "B", sale: "10", status: "weird" })).json().status).toBe("ignored"); expect((await post({ s1: sub, oid: "C", sale: "free" })).json().status).toBe("rejected"); expect((await post({ s1: sub })).json().status).toBe("ignored");
  await pool.query("update conversions set confirm_at = now() where brand_id = $1", [id]); while (await confirmDue()); expect(await pending(me)).toBe(100_02); // the network hasn't paid
  await admin.call("POST", `/v1/admin/brands/${id}/funds`, { amountPaise: 200_00, reference: `NET-${id}` }); while (await confirmDue()); expect((await me.call("GET", "/v1/wallet")).json()).toMatchObject({ pendingPaise: 0, availablePaise: 100_02 });
  await post({ s1: sub, oid: "D", sale: "2000" }); await post({ s1: sub, oid: "D", sale: "2000", status: "Rejected" }); expect(await pending(me)).toBe(0); await ledgerIsSound();
});
test("chat sellers: the shopper's code links the order", async () => {
  await connect("manual", { settings: { channel: "whatsapp", handle: "98765 43210" } });
  const t = await testLink(); expect(t.code).toMatch(/^[A-Z0-9]{6}$/); expect((await founder.call("POST", "/v1/studio/orders", { code: t.code.toLowerCase(), amountPaise: 100 })).json().status).toBe("test"); await goLive();
  const me = await login(), v = await shop(me); expect(v.url).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/); expect(decodeURIComponent(v.url)).toContain(v.code);
  const other = await login(); expect((await other.call("POST", "/v1/studio/orders", { code: v.code, amountPaise: 100 })).statusCode).toBe(404);
  await founder.call("POST", "/v1/studio/orders", { code: v.code, amountPaise: 400_00 }); await founder.call("POST", "/v1/studio/orders", { code: v.code, amountPaise: 400_00 }); expect(await pending(me)).toBe(40_00);
  expect((await founder.call("POST", "/v1/studio/orders", { code: v.code, amountPaise: 900_00 })).statusCode).toBe(409); expect((await founder.call("POST", "/v1/studio/orders", { code: "ZZZZZZ", amountPaise: 1 })).statusCode).toBe(404);
  const { orders } = (await founder.call("GET", "/v1/studio/orders")).json(); expect(orders).toMatchObject([{ orderRef: v.code, number: 1, source: "manual" }]); expect(JSON.stringify(orders)).not.toContain(me.user.email);
  await founder.call("POST", `/v1/studio/orders/${orders[0].id}/cancel`, {}); expect(await pending(me)).toBe(0);
});
test("the link checker spots redirects that lose the code, and tells a blocked visit from a broken page", async () => {
  const at = (p: string) => checkLink(`${SITE}${p}?cashvapas_click=00000000-0000-4000-8000-000000000000`);
  page = (r, s) => { const [p, qs] = r.url!.split("?"); if (p === "/keep") s.writeHead(302, { location: `/final?${qs}` }); else if (p === "/lose") s.writeHead(301, { location: "/final" }); else if (p === "/loop") s.writeHead(302, { location: `/loop?${qs}` }); else if (p === "/gone") s.writeHead(404); else if (p === "/bots") s.writeHead(403); s.end(); };
  expect(await at("/keep")).toMatchObject({ ok: true }); expect(await at("/lose")).toMatchObject({ ok: false, note: expect.stringContaining("drops our tracking code") }); expect(await at("/loop")).toMatchObject({ ok: false }); expect(await at("/gone")).toMatchObject({ ok: false }); expect(await at("/bots")).toMatchObject({ ok: true });
});
test("the checker can't be pointed at our own network", async () => {
  for (const ip of ["127.0.0.1", "10.0.0.5", "172.16.9.9", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "64:ff9b::7f00:1", "2002:7f00:1::", "224.0.0.1"]) expect(isPublicIp(ip), ip).toBe(false);
  for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"]) expect(isPublicIp(ip), ip).toBe(true);
  for (const url of [`${SITE}/`, "https://127.0.0.1/", "https://2130706433/", "https://0x7f.1/", "https://[::1]/", "https://[::ffff:127.0.0.1]/", "https://localhost/", "https://user:pw@8.8.8.8/", "https://8.8.8.8:5432/", "file:///etc/passwd"]) await expect(safeFetch(url, { allowLocal: false }), url).rejects.toThrow();
  page = (_r, s) => { s.write("x".repeat(300_000)); s.write("x".repeat(300_000)); s.write("x".repeat(300_000)); s.end(); }; expect((await safeFetch(`${SITE}/`, { maxBytes: 1000 })).body.length).toBeLessThan(400_000);
  page = () => {}; await expect(safeFetch(`${SITE}/`, { timeoutMs: 200 })).rejects.toThrow("too long");
});
test("it recognises what a store runs on", async () => {
  const d = (url: string, body = "", headers = {}) => detect(url, { body, headers });
  expect(d("https://a.example", '<script src="https://cdn.shopify.com/s/x.js">')).toBe("shopify"); expect(d("https://a.example", "", { "x-shopid": "1" })).toBe("shopify"); expect(d("https://a.example", '<link href="/wp-content/plugins/woocommerce/a.css">')).toBe("woocommerce");
  expect(d("https://www.instagram.com/tapri")).toBe("manual"); expect(d("https://a.example")).toBe("api"); expect(d("https://notinstagram.com/")).toBe("api"); expect(detect("https://a.example", null)).toBe("api");
  page = (_r, s) => { s.end('<img src="https://cdn.shopify.com/x.png">'); }; expect((await founder.call("POST", "/v1/studio/connect/detect", {})).json()).toEqual({ method: "shopify", opened: true });
  expect(Object.entries(ADAPTERS).filter(([, a]) => !(a.steps as string[]).includes("order")).map(([k]) => k)).toEqual(["tag"]); // never reports orders, so it can never give cashback
});
test("a store whose page breaks is hidden after three failed checks, and returns by itself", async () => {
  await certifyShopify(); const me = await login(), due = () => pool.query("update connections set next_check_at = now() where brand_id = $1", [brandId]), check = async () => { await due(); await checkHealth(); };
  page = (_r, s) => { s.writeHead(500); s.end(); };
  await check(); await check(); expect((await state()).status).toBe("live"); // a blip isn't enough
  await check(); expect(await state()).toMatchObject({ status: "failing", problem_kind: "link" }); expect((await me.call("POST", "/v1/clicks", { offerId })).statusCode).toBe(404);
  page = ok; await due(); await Promise.all([checkHealth(), checkHealth(), checkHealth()]); expect((await state()).status).toBe("live"); expect((await me.call("POST", "/v1/clicks", { offerId })).statusCode).toBe(200);
  expect(await q(pool, "select type from events where user_id = $1 and type in ('brand.hidden','brand.back') order by id", [founder.user.id])).toEqual([{ type: "brand.hidden" }, { type: "brand.back" }]);
});
test("a store that goes quiet is judged by its own history", async () => {
  await certifyShopify(); const me = await login();
  const history = async (visits: number, orders: number, since: number) => {
    await pool.query("truncate customers, refunds, missing_orders"); await pool.query("delete from conversions where brand_id = $1", [brandId]); await pool.query("delete from clicks where brand_id = $1 and not is_test", [brandId]);
    const add = (many: number, when: string) => pool.query(`insert into clicks (offer_id, brand_id, user_id, user_bps, sharer_bps, platform_bps, order_cap_paise, hold_days, created_at) select $1,$2,$3,1000,0,200,100000,7, now() - interval '${when}' from generate_series(1,$4) returning id`, [offerId, brandId, me.user.id, many]);
    const old = (await add(visits, "20 days")).rows; await add(since, "1 day");
    for (const [i, k] of old.slice(0, orders).entries()) await pool.query("insert into conversions (click_id, brand_id, offer_id, external_id, user_id, amount_paise, cashback_paise, sharer_paise, platform_paise, status, confirm_at, user_bps, created_at) values ($1,$2,$3,$4,$5,100,0,0,0,'reversed',now(),1000, now() - interval '19 days')", [k.id, brandId, offerId, `H${i}`, me.user.id]);
    await pool.query("update connections set status = 'live', problem = null, problem_kind = null, last_order_at = now() - interval '10 days', next_check_at = now() where brand_id = $1", [brandId]); await checkHealth(); return (await state()).status;
  };
  expect(await history(100, 50, 40)).toBe("failing"); // sells to half its visitors: 40 visits and nothing is wrong
  expect(await history(1000, 20, 40)).toBe("live"); // sells to 2%: 40 visits and nothing is normal
  expect(await history(10, 5, 500)).toBe("live"); // too new to judge
  expect(await history(100, 50, 40)).toBe("failing");
  await paid(5001, clickIn((await testLink()).url)); expect((await state()).status).toBe("live"); // a passing test brings it back
});

// ---------- Missing orders ----------
const report = (me: Me, click: string, orderRef = "M1", amountPaise = 500_00) => me.call("POST", "/v1/missing", { clickId: click, orderRef, amountPaise });
const late = () => pool.query("update missing_orders set decide_by = now() - interval '1 second' where status = 'open'");
const team = async (click: string, approve = true) => admin.call("POST", `/v1/admin/missing/${(await q(pool, "select id from missing_orders where click_id = $1 order by created_at desc limit 1", [click]))[0].id}`, approve ? { approve, code: "payment_seen" } : { approve, code: "no_payment", reason: "No proof of this order" });
test("silence never pays: an unanswered report goes to our team after the deadline, and counts against the seller", async () => {
  await certifyShopify(); const me = await login(), click = clickIn((await shop(me)).url), stranger = await login();
  expect((await report(stranger, click)).statusCode).toBe(404); expect((await report(me, click)).statusCode).toBe(200); expect((await report(me, click, "M2")).json().code).toBe("reported");
  await settleOverdue(); expect(await pending(me)).toBe(0); // not before time
  await pool.query("update clicks set created_at = now() - interval '29 days' where id = $1", [click]); await pool.query("update missing_orders set created_at = now() - interval '3 days' where click_id = $1", [click]); await pool.query("update clicks set created_at = now() - interval '31 days' where id = $1", [click]);
  await late(); await Promise.all([settleOverdue(), settleOverdue(), settleOverdue()]); expect(await pending(me)).toBe(0);
  expect(await q(pool, "select status, unanswered from missing_orders where click_id = $1", [click])).toEqual([{ status: "escalated", unanswered: true }]); expect((await admin.call("GET", `/v1/admin/brands/${brandId}/record`)).json()).toMatchObject({ silent: 1 });
  await Promise.all([team(click), team(click)]); expect(await pending(me)).toBe(50_00); // judged by when they reported it
  await paid(1, click); expect(await pending(me)).toBe(50_00); await ledgerIsSound();
});
test("a report and the real order arriving together pay once", async () => {
  await certifyShopify(); const me = await login();
  for (let i = 0; i < 6; i++) {
    const click = clickIn((await shop(me)).url), before = await pending(me), id = 7000 + i;
    await report(me, click, String(id)); const [m] = await q(pool, "select id from missing_orders where click_id = $1", [click]);
    const rs = await Promise.all([paid(id, click), founder.call("POST", `/v1/studio/missing/${m.id}`, { approve: true }), paid(id, click)]);
    expect(rs.every((r) => r.statusCode < 500)).toBe(true); expect((await pending(me)) - before).toBe(50_00);
  }
  await ledgerIsSound();
});
test("declining needs a reason, and the shopper can ask our team", async () => {
  await certifyShopify(); const me = await login(), other = await login(); await report(me, clickIn((await shop(me)).url));
  const [m] = await q(pool, "select id from missing_orders where user_id = $1", [me.user.id]), no = (who: Me, body: object) => who.call("POST", `/v1/studio/missing/${m.id}`, body);
  expect((await no(founder, { approve: false })).statusCode).toBe(400); expect((await no(other, { approve: false, reason: "not mine at all" })).statusCode).toBe(404);
  expect((await me.call("POST", `/v1/missing/${m.id}/escalate`, {})).statusCode).toBe(404); await no(founder, { approve: false, code: "no_payment", reason: "We have no such order." });
  await late(); await settleOverdue(); expect(await pending(me)).toBe(0);
  expect((await other.call("POST", `/v1/missing/${m.id}/escalate`, {})).statusCode).toBe(404); expect((await me.call("POST", `/v1/missing/${m.id}/escalate`, {})).statusCode).toBe(200);
  expect((await no(founder, { approve: false, reason: "Still no such order." })).statusCode).toBe(409); expect((await admin.call("GET", "/v1/admin/queue")).json().missing.filter((x: any) => x.id === m.id)).toHaveLength(1);
  await admin.call("POST", `/v1/admin/missing/${m.id}`, { approve: true, code: "payment_seen" }); expect(await pending(me)).toBe(50_00); await ledgerIsSound();
});
test("someone whose reports keep being refused has to write to us, and a flood of reports raises an alarm", async () => {
  await certifyShopify(); const me = await login();
  await Promise.all(Array.from({ length: 6 }, async (_, i) => report(me, clickIn((await shop(me)).url), `G${i}`))); expect((await q(pool, "select count(*) n from missing_orders where user_id = $1 and status in ('open','escalated')", [me.user.id]))[0].n).toBe(3);
  await late(); await settleOverdue(); for (const { click_id } of await q(pool, "select click_id from missing_orders where user_id = $1", [me.user.id])) await team(click_id, false);
  expect((await report(me, clickIn((await shop(me)).url), "H1")).json()).toMatchObject({ code: "too_many" }); expect((await q(pool, "select 1 from alerts where key like $1", [`reports:${brandId}:%`]))).toHaveLength(0);
  for (let i = 0; i < 4; i++) { const who = await login(); for (let j = 0; j < 2; j++) expect((await report(who, clickIn((await shop(who)).url), `J${i}${j}`)).statusCode).toBe(200); }
  expect((await q(pool, "select 1 from alerts where key like $1", [`reports:${brandId}:%`]))).toHaveLength(1);
});

// ---------- Chat orders, confirmed by both sides ----------
async function chatShop() { await connect("manual", { settings: { channel: "whatsapp", handle: "98765 43210" } }); await founder.call("POST", "/v1/studio/orders", { code: (await testLink()).code, amountPaise: 100 }); await goLive(); }
const visitChat = async (me: Me) => { const { code } = await shop(me), [k] = await q(pool, "select id from clicks where code = $1", [code]); return { code: code as string, click: k.id as string }; };
const paidChat = (me: Me, clickId: string, amountPaise = 500_00, extra: object = {}) => me.call("POST", "/v1/missing", { clickId, amountPaise, ...extra });
const claimOf = async (click: string) => (await q(pool, "select id, status, auto, reason from missing_orders where click_id = $1 order by created_at desc limit 1", [click]))[0];
const typeIn = (code: string, amountPaise: number) => founder.call("POST", "/v1/studio/orders", { code, amountPaise });
test("chat order: the shopper says what they paid, the seller says yes, and it pays once and can be returned", async () => {
  await chatShop(); const me = await login(), v = await visitChat(me);
  expect((await me.call("GET", "/v1/visits")).json().visits).toMatchObject([{ clickId: v.click, code: v.code }]);
  expect((await paidChat(await login(), v.click)).statusCode).toBe(404);
  expect((await paidChat(me, v.click, 500_00, { paymentRef: "412345678901", orderRef: "made up" })).statusCode).toBe(200); expect((await paidChat(me, v.click)).json().code).toBe("reported");
  expect((await founder.call("GET", "/v1/studio/orders")).json().missing).toMatchObject([{ orderRef: v.code, chat: true, paymentRef: "412345678901", amountPaise: 500_00 }]); expect(await pending(me)).toBe(0);
  const { id } = await claimOf(v.click), yes = () => founder.call("POST", `/v1/studio/missing/${id}`, { approve: true });
  const rs = await Promise.all([yes(), yes(), typeIn(v.code, 500_00), yes(), typeIn(v.code, 500_00)]); expect(rs.every((r) => r.statusCode < 500)).toBe(true);
  expect(await pending(me)).toBe(50_00); expect(await claimOf(v.click)).toMatchObject({ status: "approved", auto: false }); expect((await paidChat(me, v.click)).json().code).toBe("tracked");
  const { orders } = (await founder.call("GET", "/v1/studio/orders")).json(); expect(orders).toMatchObject([{ orderRef: v.code, source: "manual" }]);
  await founder.call("POST", `/v1/studio/orders/${orders[0].id}/cancel`, {}); expect(await pending(me)).toBe(0); expect((await paidChat(me, v.click)).json().code).toBe("returned"); await ledgerIsSound();
});
test("chat order: a silent seller is never taken as yes, and a no goes to our team, not round again", async () => {
  await chatShop(); const me = await login(), a = await visitChat(me); await paidChat(me, a.click); await settleOverdue(); expect(await pending(me)).toBe(0);
  await late(); await Promise.all([settleOverdue(), settleOverdue()]); expect(await pending(me)).toBe(0); expect(await claimOf(a.click)).toMatchObject({ status: "escalated", auto: false }); await team(a.click); expect(await pending(me)).toBe(50_00);
  await typeIn(a.code, 500_00); expect(await pending(me)).toBe(50_00); // the seller catches up later
  const b = await visitChat(me); await paidChat(me, b.click, 900_00); const { id } = await claimOf(b.click);
  await founder.call("POST", `/v1/studio/missing/${id}`, { approve: false, reason: "No payment from them." });
  expect((await paidChat(me, b.click, 900_00)).json().code).toBe("answered"); expect((await me.call("GET", "/v1/visits")).json().visits.map((x: any) => x.clickId)).not.toContain(b.click);
  await me.call("POST", `/v1/missing/${id}/escalate`, {}); await admin.call("POST", `/v1/admin/missing/${id}`, { approve: true, code: "payment_seen" }); expect(await pending(me)).toBe(140_00); await ledgerIsSound();
});
test("chat order: a seller can't settle it with a tiny amount, and one purchase under two codes gets a person", async () => {
  await chatShop(); const me = await login(), a = await visitChat(me); await paidChat(me, a.click, 500_00);
  expect((await typeIn(a.code, 1_00)).json().code).toBe("amount_differs"); expect((await claimOf(a.click)).status).toBe("open"); expect(await pending(me)).toBe(0);
  expect((await typeIn(a.code, 450_00)).statusCode).toBe(200); expect(await pending(me)).toBe(45_00); expect((await claimOf(a.click)).status).toBe("approved"); // without delivery
  const b = await visitChat(me); await paidChat(me, b.click, 480_00); await late(); await settleOverdue(); expect((await claimOf(b.click)).status).toBe("escalated"); expect(await pending(me)).toBe(45_00);
  const c = await visitChat(me); await typeIn(c.code, 1_00); const r = (await paidChat(me, c.click, 700_00)).json(); expect(r.code).toBe("amount_differs"); expect(r.message).toContain("₹1"); await ledgerIsSound();
});
test("chat order: the seller's WhatsApp button counts only from their own phone, and only once", async () => {
  await chatShop(); await pool.query("update deliveries set status = 'done' where consumer = 'whatsapp'"); await pool.query("update users set phone = '+919811111111', whatsapp_at = now() where id = $1", [founder.user.id]);
  const me = await login(), v = await visitChat(me), sent: any[] = []; await paidChat(me, v.click); const { id } = await claimOf(v.click);
  await pool.query("update deliveries set next_at = now() where consumer = 'whatsapp' and status = 'waiting'"); await deliverWhatsapp(async (...x: any[]) => { sent.push(x); return "wamid.c"; }); expect(sent).toMatchObject([["+919811111111", "order.claimed", { code: v.code, id }]]);
  const press = (from: string, payload: string, secret = "wa-secret") => { const body = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from, type: "button", button: { payload, text: "x" } }] } }] }] }); return app.inject({ method: "POST", url: "/v1/whatsapp/webhook", payload: body, headers: { "content-type": "application/json", "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}` } }); };
  expect((await press("919811111111", `order:yes:${id}`, "guess")).statusCode).toBe(401); await press("919822222222", `order:yes:${id}`); await press("919811111111", "order:yes:------------------------------------"); expect(await pending(me)).toBe(0);
  for (const r of await Promise.all([1, 2, 3].map(() => press("919811111111", `order:yes:${id}`)))) expect(r.statusCode).toBe(200);
  await press("919811111111", `order:no:${id}`); expect(await pending(me)).toBe(50_00); expect((await claimOf(v.click)).status).toBe("approved"); await ledgerIsSound();
});
test("chat order: we ask the shopper once the next day, unless it's already sorted", async () => {
  await chatShop(); while (await askChatBuyers()); const asked = async (m: Me) => (await q(pool, "select count(*) n from events where type = 'chat.ask' and user_id = $1", [m.user.id]))[0].n;
  const a = await login(), b = await login(), c = await login(), old = await visitChat(a), last = await visitChat(a), told = await visitChat(b); await visitChat(c); await paidChat(b, told.click);
  await askChatBuyers(); expect(await asked(a)).toBe(0); // too soon
  await pool.query("update clicks set created_at = created_at - interval '1 day' where id = any($1)", [[old.click, last.click, told.click]]);
  await Promise.all([askChatBuyers(), askChatBuyers()]); while (await askChatBuyers()); expect([await asked(a), await asked(b), await asked(c)]).toEqual([1, 0, 0]);
});

const orderOf = async (click: string) => (await q(pool, "select * from conversions where click_id = $1 order by created_at limit 1", [click]))[0];
const dispute = (me: Me, id: string, body: object = {}) => me.call("POST", `/v1/orders/${id}/dispute`, { note: "I still have it.", ...body });
const settle = (id: string, approve = true) => admin.call("POST", `/v1/admin/missing/${id}`, approve ? { approve, code: "payment_seen" } : { approve, code: "no_payment", reason: "The seller sent proof." });
test("dispute: an order wrongly marked returned comes back once, and the seller can't undo it", async () => {
  await chatShop(); const me = await login(), v = await visitChat(me); await typeIn(v.code, 500_00); const { id } = await orderOf(v.click), cancel = () => founder.call("POST", `/v1/studio/orders/${id}/cancel`, {});
  await cancel(); expect(await pending(me)).toBe(0); expect((await me.call("GET", "/v1/wallet")).json().conversions[0]).toMatchObject({ canDispute: true, checking: false });
  expect((await dispute(await login(), id)).statusCode).toBe(404); expect((await dispute(me, id, { note: "" })).statusCode).toBe(400);
  const asked = await Promise.all([1, 2, 3, 4].map(() => dispute(me, id))); expect(asked.map((r) => r.statusCode).sort()).toEqual([200, 409, 409, 409]); await ledgerIsSound();
  expect((await me.call("GET", "/v1/wallet")).json().conversions[0]).toMatchObject({ canDispute: false, checking: true }); expect((await admin.call("GET", "/v1/admin/queue")).json().missing).toContainEqual(expect.objectContaining({ orderRef: v.code, orderStatus: "reversed", note: "I still have it." }));
  const m = await claimOf(v.click); expect((await founder.call("POST", `/v1/studio/missing/${m.id}`, { approve: false, reason: "They returned it." })).statusCode).toBe(409);
  const rs = await Promise.all([settle(m.id), settle(m.id), cancel(), settle(m.id)]); expect(rs.every((r) => r.statusCode < 500)).toBe(true); expect(await pending(me)).toBe(50_00);
  expect((await cancel()).json().code).toBe("checked"); expect(await pending(me)).toBe(50_00); expect((await dispute(me, id)).json().code).toBe("no_dispute"); await ledgerIsSound();
  await pool.query("update conversions set confirm_at = now() - interval '1 hour' where id = $1", [id]); await confirmDue(); expect((await me.call("GET", "/v1/wallet")).json()).toMatchObject({ pendingPaise: 0, availablePaise: 50_00 }); await ledgerIsSound();
});
test("dispute: a low amount waits for our team, then is topped up to what was paid", async () => {
  await chatShop(); const me = await login(), v = await visitChat(me); await typeIn(v.code, 100_00); const { id } = await orderOf(v.click); expect(await pending(me)).toBe(10_00);
  expect((await dispute(me, id)).statusCode).toBe(400); expect((await dispute(me, id, { amountPaise: 90_00 })).statusCode).toBe(400); expect((await dispute(me, id, { amountPaise: 500_00 })).statusCode).toBe(200);
  await pool.query("update conversions set confirm_at = now() - interval '1 hour' where id = $1", [id]); await confirmDue(); expect(await pending(me)).toBe(10_00); // held while we look
  await settle((await claimOf(v.click)).id); expect(await pending(me)).toBe(50_00); expect(await orderOf(v.click)).toMatchObject({ amount_paise: 500_00, status: "pending" }); await ledgerIsSound();
  await confirmDue(); expect((await me.call("GET", "/v1/wallet")).json()).toMatchObject({ pendingPaise: 0, availablePaise: 50_00 });
  const w = await visitChat(me); await typeIn(w.code, 100_00); await dispute(me, (await orderOf(w.click)).id, { amountPaise: 500_00 }); await settle((await claimOf(w.click)).id, false); expect(await pending(me)).toBe(10_00); expect((await dispute(me, (await orderOf(w.click)).id, { amountPaise: 500_00 })).statusCode).toBe(409); await ledgerIsSound();
});
test("dispute: a seller who puts it right themselves can't be charged twice", async () => {
  await chatShop(); const me = await login(), v = await visitChat(me); await typeIn(v.code, 500_00); const first = (await orderOf(v.click)).id; await founder.call("POST", `/v1/studio/orders/${first}/cancel`, {}); await dispute(me, first); const m = await claimOf(v.click);
  await Promise.all([typeIn(v.code, 500_00), settle(m.id)]); await settle(m.id); await ledgerIsSound();
  expect(await pending(me)).toBe(50_00); expect((await claimOf(v.click)).status).toBe("approved"); expect(await q(pool, "select 1 from conversions where click_id = $1 and status <> 'reversed'", [v.click])).toHaveLength(1);
});
test("dispute: orders a store reports by itself can't be disputed", async () => {
  await certifyShopify(); const me = await login(), click = clickIn((await shop(me)).url); await paid(1, click); expect((await me.call("GET", "/v1/wallet")).json().conversions[0].canDispute).toBe(false);
  expect((await dispute(me, (await orderOf(click)).id, { amountPaise: 900_00 })).json().code).toBe("no_dispute");
});
test("sellers who keep getting it wrong are brought to the team, once for each new problem", async () => {
  await chatShop(); const me = await login(), alerts = () => q(pool, "select detail from alerts where key like $1", [`seller:${brandId}:%`]);
  for (let i = 0; i < 3; i++) {
    const v = await visitChat(me); await typeIn(v.code, 500_00 + i); const { id } = await orderOf(v.click); await founder.call("POST", `/v1/studio/orders/${id}/cancel`, {}); await dispute(me, id); await settle((await claimOf(v.click)).id);
    await watchSellers(); await watchSellers(); expect(await alerts()).toHaveLength(i); // the first time could be a mistake
    if (i === 1) { await pool.query("update alerts set resolved_at = now() where key like 'seller:%'"); await watchSellers(); expect(await q(pool, "select 1 from alerts where key like 'seller:%' and resolved_at is null")).toEqual([]); }
  }
  expect((await admin.call("GET", `/v1/admin/brands/${brandId}/record`)).json()).toEqual({ orders: 3, returned: 0, refused: 0, silent: 0, overruled: 3 }); expect((await founder.call("GET", `/v1/admin/brands/${brandId}/record`)).statusCode).toBe(403);
});

// ---------- Customers, reviews, photos, leaving ----------
test("customer numbers are handed out in order, with no gaps or repeats", async () => {
  await certifyShopify(); const people = await Promise.all(Array.from({ length: 12 }, () => login()));
  const clicks = await Promise.all(people.map(async (p) => clickIn((await shop(p)).url))); await Promise.all(clicks.flatMap((c, i) => [paid(100 + i, c), paid(100 + i, c)]));
  expect((await q(pool, "select number from customers where brand_id = $1 order by 1", [brandId])).map((r) => r.number)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  clearFeedCache(); expect((await app.inject(`/v1/brands/${slug}`)).json().brand.customers).toBe(12);
});
test("only buyers can review, once each, and the average stays right", async () => {
  await certifyShopify(); const a = await login(), b = await login(), rate = (m: Me, rating: number) => m.call("POST", `/v1/brands/${slug}/review`, { rating, body: "Good" });
  expect((await rate(a, 5)).json().code).toBe("not_a_customer"); expect((await rate(founder, 5)).statusCode).toBe(409);
  await paid(1, clickIn((await shop(a)).url)); await paid(2, clickIn((await shop(b)).url)); await Promise.all([rate(a, 1), rate(a, 5), rate(b, 3), rate(a, 5)]); await rate(a, 4);
  const sums = () => q(pool, "select rating_sum s, rating_count c, (select sum(rating)::int from reviews where brand_id = b.id and not hidden) rs from brands b where id = $1", [brandId]); expect((await sums())[0]).toEqual({ s: 7, c: 2, rs: 7 });
  const [r] = await q(pool, "select id from reviews where user_id = $1", [a.user.id]); await admin.call("POST", `/v1/admin/reviews/${r.id}/hide`, {}); await admin.call("POST", `/v1/admin/reviews/${r.id}/hide`, {}); expect((await sums())[0]).toEqual({ s: 3, c: 1, rs: 3 }); expect((await rate(a, 5)).statusCode).toBe(409);
  const seen = (await app.inject(`/v1/brands/${slug}`)).json(); expect(JSON.stringify(seen)).not.toContain("mail.example");
});
test("founders choose whether to share traction, and it only counts real orders", async () => {
  await certifyShopify(); const me = await login(), url = `/v1/brands/${slug}/traction`; await paid(1, clickIn((await shop(me)).url)); await paid(2, clickIn((await shop(me)).url)); await paid(3, clickIn((await shop(me)).url)); await shopify("orders/cancelled", { id: 3 });
  expect((await app.inject(url)).statusCode).toBe(404); await founder.call("POST", "/v1/studio/traction", { on: true });
  // Orders that can still be sent back could be made just for this page, so they wait.
  expect((await app.inject(url)).json()).toMatchObject({ orders: 0, salesPaise: 0, waiting: 2 });
  await pool.query("update conversions set confirm_at = now() where brand_id = $1", [brandId]); await confirmDue(); expect((await app.inject(url)).json()).toMatchObject({ orders: 2, salesPaise: 1000_00, buyers: 1, repeatBuyers: 0, automatic: 2, waiting: 0 }); // one day isn't coming back
  await pool.query("update conversions set created_at = now() - interval '3 days' where brand_id = $1 and external_id = '1'", [brandId]); expect((await app.inject(url)).json().repeatBuyers).toBe(1);
});
test("photos are re-encoded, stripped and limited", async () => {
  const img = (c: string, size = 600) => sharp({ create: { width: size, height: size, channels: 3, background: c } }).withExif({ IFD0: { Copyright: "SECRET-PLACE" } }).jpeg().toBuffer(), up = (b: Buffer, type = "image/jpeg") => founder.call("POST", "/v1/studio/photos", b, { "content-type": type });
  const { id } = (await up(await img("red"))).json(), got = await app.inject(`/v1/images/${id}?w=480`); expect(got.headers["content-type"]).toBe("image/webp"); expect(got.rawPayload.includes("SECRET-PLACE")).toBe(false);
  expect((await up(Buffer.from("<svg onload=alert(1)>"))).statusCode).toBe(400); expect((await up(await img("red", 100))).statusCode).toBe(400); expect((await up(Buffer.from("x"), "image/svg+xml")).statusCode).toBe(415);
  await Promise.all(["blue", "green", "white", "black", "pink", "cyan", "gray"].map(async (c) => up(await img(c)))); expect((await q(pool, "select cardinality(photos) n from brands where id = $1", [brandId]))[0].n).toBe(6);
  expect((await founder.call("POST", "/v1/studio/photos/arrange", { ids: ["f".repeat(32)] })).statusCode).toBe(400);
});
test("deleting an account removes the person and keeps the books", async () => {
  await certifyShopify(); const me = await login(), mail = me.user.email; await paid(1, clickIn((await shop(me)).url)); await me.call("POST", `/v1/brands/${slug}/save`, { on: true });
  expect((await founder.call("POST", "/v1/account/delete", { lose: 0 })).json().code).toBe("has_startup"); expect((await me.call("POST", "/v1/account/delete", { lose: 0 })).json().code).toBe("balance_changed");
  await pool.query("update sessions set confirmed_at = 'epoch' where user_id = $1", [me.user.id]); expect((await me.call("POST", "/v1/account/delete", { lose: 50_00 })).json().code).toBe("confirm_identity"); await pool.query("update sessions set confirmed_at = now() where user_id = $1", [me.user.id]);
  expect((await me.call("POST", "/v1/account/delete", { lose: 50_00 })).statusCode).toBe(200); expect((await me.call("GET", "/v1/wallet")).statusCode).toBe(401);
  expect((await q(pool, "select email, phone, name from users where id = $1", [me.user.id]))[0]).toEqual({ email: null, phone: null, name: "Deleted" });
  const again = await login(mail); expect(again.user.id).not.toBe(me.user.id); expect(await pending(again)).toBe(0); await ledgerIsSound();
});
test("sorting pages through every offer without repeats", async () => {
  for (const sort of ["popular", "new", "rate"]) { const r = (await app.inject(`/v1/offers?sort=${sort}`)).json(); expect(new Set(r.items.map((i: any) => i.id)).size).toBe(r.items.length); expect(r.items.length).toBeGreaterThan(3); if (sort === "rate") expect(r.items.map((i: any) => i.publicBps)).toEqual(r.items.map((i: any) => i.publicBps).sort((a: number, b: number) => b - a)); }
});

// ---------- The team's app ----------
test("admin actions only work from the admin site, and money needs a fresh check", async () => {
  const c = (await app.inject({ method: "POST", url: "/v1/auth/code", payload: { email: "admin@campus.example" }, remoteAddress: "10.9.9.9" })).json(), r = await app.inject({ method: "POST", url: "/v1/auth/verify", payload: { challengeId: c.challengeId, code: c.devCode }, remoteAddress: "10.9.9.9" });
  const cookie = `sid=${r.cookies.find((x) => x.name === "sid")!.value}`, send = (origin: string, url = `/v1/admin/brands/${brandId}/status`, payload: object = { status: "approved" }) => app.inject({ method: "POST", url, payload, headers: { cookie, origin } });
  expect((await send("http://localhost:3000")).json().code).toBe("bad_origin"); expect((await send("http://localhost:3002")).json().code).toBe("bad_origin"); expect((await send("https://evil.example")).json().code).toBe("bad_origin"); expect((await send("http://localhost:3001")).statusCode).toBe(200);
  await pool.query("update sessions set confirmed_at = 'epoch' where user_id = $1", [admin.user.id]);
  const fund = [`/v1/admin/brands/${brandId}/funds`, { amountPaise: 100, reference: "UTR-FRESH" }] as const;
  expect((await send("http://localhost:3001", ...fund)).json().code).toBe("confirm_identity"); await pool.query("update sessions set confirmed_at = now() where user_id = $1", [admin.user.id]); expect((await send("http://localhost:3001", ...fund)).statusCode).toBe(200);
});
test("the business app can act for founders, and for nobody else's startup", async () => {
  const c = (await app.inject({ method: "POST", url: "/v1/auth/code", payload: { email: "biz-origin@mail.example" }, remoteAddress: "10.9.9.8" })).json(), r = await app.inject({ method: "POST", url: "/v1/auth/verify", payload: { challengeId: c.challengeId, code: c.devCode }, remoteAddress: "10.9.9.8", headers: { origin: "http://localhost:3002" } });
  const cookie = `sid=${r.cookies.find((x) => x.name === "sid")!.value}`, send = (origin: string, url: string, payload: object) => app.inject({ method: "POST", url, payload, headers: { cookie, origin } });
  const mine = { name: "Origin Test", tagline: "Made in a hostel room", category: "food", palette: 1, websiteUrl: "https://wa.me/919811122233" };
  expect((await send("https://evil.example", "/v1/studio/brand", mine)).json().code).toBe("bad_origin");
  expect((await send("http://localhost:3002", "/v1/studio/brand", mine)).statusCode).toBe(200);
  const [other] = (await pool.query("select id from offers where brand_id = $1 limit 1", [brandId])).rows;
  if (other) expect((await send("http://localhost:3002", `/v1/studio/offers/${other.id}/status`, { status: "paused" })).statusCode).toBe(409);
});
test("only admins reach the team's pages", async () => {
  const me = await login(); for (const url of ["queue", "business", "people?q=abc", "reviews", "activity", `brands/${brandId}/connect`]) { expect((await me.call("GET", `/v1/admin/${url}`)).statusCode, url).toBe(403); expect((await app.inject(`/v1/admin/${url}`)).statusCode, url).toBe(401); expect((await admin.call("GET", `/v1/admin/${url}`)).statusCode, url).toBe(200); }
});
test("blocking someone ends their sessions, stops sign-in and is written down", async () => {
  const me = await login(), mail = me.user.email, find = async (s: string) => (await admin.call("GET", `/v1/admin/people?q=${encodeURIComponent(s)}`)).json().people;
  expect((await find(mail.slice(0, 6).toUpperCase())).map((p: any) => p.id)).toContain(me.user.id); expect(await find("%%%")).toEqual([]);
  const block = (id: string, b: object) => admin.call("POST", `/v1/admin/people/${id}/block`, b);
  expect((await block(me.user.id, { on: true })).statusCode).toBe(400); expect((await block(admin.user.id, { on: true, reason: "testing" })).statusCode).toBe(409); expect((await block(me.user.id, { on: true, reason: "Fake orders" })).statusCode).toBe(200);
  expect((await me.call("GET", "/v1/wallet")).statusCode).toBe(401); expect((await login(mail)).user).toBeUndefined();
  await block(me.user.id, { on: false }); expect((await login(mail)).user.id).toBe(me.user.id);
  expect((await admin.call("GET", "/v1/admin/activity")).json().entries.filter((e: any) => e.what === mail && e.action !== "people.viewed").map((e: any) => e.action)).toEqual(["people.unblocked", "people.blocked"]);
});
