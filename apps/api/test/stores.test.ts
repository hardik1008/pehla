import { afterAll, beforeAll, expect, test } from "vitest";
import type { FastifyInstance } from "fastify";
import { back, isAmazon, points, splitOrder } from "@cashvapas/shared";
import { buildApp } from "../src/app";
import { withoutTags } from "../src/connect/adapters";
import { pool, q } from "../src/db";
import { deliverInApp, render } from "../src/events";
import { migrate } from "../src/migrate";
import { confirmDue } from "../src/rewards";

let app: FastifyInstance, admin: Me, n = 0;
type Me = Awaited<ReturnType<typeof login>>;
async function login(email = `s${++n}@mail.example`) {
  const remoteAddress = `10.9.${n >> 8}.${n & 255}`, ask = (url: string, payload: object) => app.inject({ method: "POST", url, payload, remoteAddress, headers: { "x-client": "mobile" } });
  const c = (await ask("/v1/auth/code", { email })).json(), r = (await ask("/v1/auth/verify", { challengeId: c.challengeId, code: c.devCode })).json();
  return { user: r.user, call: (method: any, url: string, payload?: any, headers = {}) => app.inject({ method, url, payload, remoteAddress, headers: { authorization: `Bearer ${r.token}`, ...headers } }) };
}
beforeAll(async () => {
  if (!/test/.test(process.env.DATABASE_URL!)) throw new Error("refusing to wipe a database without 'test' in its name");
  await pool.query("drop schema public cascade; create schema public"); await migrate();
  app = await buildApp(); admin = await login("admin@campus.example");
});
afterAll(async () => { await app.close(); await pool.end(); });

const base = { tagline: "Everything, delivered", category: "tech", creditPaise: 1_00_000_00, holdDays: 60 };
const network = (host: string, more = {}) => ({ ...base, name: host.split(".")[0], websiteUrl: `https://www.${host}/`, template: "https://net.example/c?a=7&sub={click}&u={url}", click: "sub", order: "oid", amount: "sale", commissionBps: 700, publicBps: 500, ...more });
const tagged = (host: string, more = {}) => ({ ...base, name: host.split(".")[0], websiteUrl: `https://www.${host}/`, method: "tag", value: "mine-21", reward: "none", inApp: false, ...more });
const add = (p: object) => admin.call("POST", "/v1/admin/partners", p);
/** A partner store that has passed its test. */
async function store(p: ReturnType<typeof network>) {
  const { id, slug, secret } = (await add(p)).json(), [o] = await q(pool, "select id from offers where brand_id = $1", [id]);
  const post = (x: Record<string, string>) => app.inject(`/v1/postback/${id}?${new URLSearchParams({ token: secret, ...x })}`), sub = (url: string) => new URL(url).searchParams.get("sub")!;
  await post({ sub: sub((await admin.call("POST", `/v1/admin/brands/${id}/connect/test`, {})).json().url), oid: "T", sale: "10" });
  return { id: id as string, slug: slug as string, offerId: o.id as string, post, sub, visit: async (me: Me) => sub((await me.call("POST", "/v1/clicks", { offerId: o.id })).json().url), pay: (amountPaise: number) => admin.call("POST", `/v1/admin/brands/${id}/funds`, { amountPaise, reference: `N${++n}-${id}` }) };
}
const release = async (id: string) => { await pool.query("update conversions set confirm_at = now() where brand_id = $1", [id]); while (await confirmDue()); };
const wallet = async (m: Me) => (await m.call("GET", "/v1/wallet")).json();
const deal = async (text: string) => {
  const { id } = (await admin.call("POST", "/v1/admin/deals", { text })).json(), d = (await admin.call("GET", "/v1/admin/deals")).json().deals.find((x: any) => x.id === id);
  await admin.call("POST", `/v1/admin/deals/${id}/publish`, { rev: d.rev, title: d.title, url: d.url, pricePaise: d.pricePaise, wasPaise: d.wasPaise, code: d.code, days: 3 }); return id as string;
};
const inShop = async (id: string, headers = {}) => (await app.inject({ url: "/v1/deals", headers })).json().deals.find((d: any) => d.id === id), PHONE = { "x-client": "mobile" };
async function ledgerIsSound() {
  expect((await q(pool, "select coalesce(sum(amount_paise),0)::bigint s from entries"))[0].s).toBe(0);
  expect(await q(pool, "select a.id from accounts a left join entries e on e.account_id = a.id where a.kind in ('user_pending','user_available','points_pending','points_available','brand_funds') group by a.id having a.balance_paise <> coalesce(sum(e.amount_paise),0)")).toEqual([]);
  for (const [kind, reward] of [["user_pending", "cash"], ["points_pending", "points"]]) expect((await q(pool, "select (select coalesce(sum(balance_paise),0) from accounts where kind = $1)::bigint - (select coalesce(sum(cashback_paise),0) from conversions where status = 'pending' and reward = $2 and user_id is not null)::bigint d", [kind, reward]))[0].d, kind).toBe(0);
  expect((await q(pool, "select (select coalesce(sum(e.amount_paise),0) from entries e join accounts a on a.id = e.account_id where a.kind = 'gift_clearing')::bigint - (select coalesce(sum(amount_paise),0) from gift_cards where status = 'requested')::bigint d"))[0].d).toBe(0);
}

test("the words and sums", () => {
  expect(points(1_00)).toBe("1 point"); expect(points(12_345_00)).toBe("12,345 points"); expect(back(500, "cash")).toBe("5% back"); expect(back(500, "points")).toBe("5% back in points"); expect(back(0, "none")).toBe("No cashback");
  expect(splitOrder(999_00, { reward: "points", userBps: 500, sharerBps: 0, platformBps: 200, orderCapPaise: 1e9 })).toEqual({ cashback: 49_00, sharer: 0, platform: 19_98, cost: 68_98 });
  for (const yes of ["amazon.in", "https://www.amazon.in/dp/1?x=2", "amazon.com", "amazon.co.uk", "amzn.to", "https://amzn.in/d/1"]) expect(isAmazon(yes), yes).toBe(true);
  for (const no of ["myamazon.in", "amazon.in.evil.example", "https://shop.example/amazon.in", "flipkart.com"]) expect(isAmazon(no), no).toBe(false);
  expect(withoutTags("https://www.amazon.in/dp/B0?tag=loot-21&th=1&linkCode=ll1&utm_source=x&ascsubtag=q")).toBe("https://www.amazon.in/dp/B0?th=1"); expect(withoutTags("https://www.flipkart.com/p/i?pid=9&affid=loot&affExtParam1=z")).toBe("https://www.flipkart.com/p/i?pid=9");
});

test("a store can’t be set up to break its own rules or lose money", async () => {
  expect((await (await login()).call("POST", "/v1/admin/partners", network("a.example"))).statusCode).toBe(403);
  for (const p of [tagged("amazon.in", { reward: "cash", publicBps: 100, commissionBps: 300 }), tagged("amazon.in", { inApp: true }), network("amazon.in"), network("amazon.in", { reward: "points" }), network("amazon.in", { reward: "none", publicBps: 0 }), // still on in the app
    tagged("other.example", { reward: "cash", publicBps: 100, commissionBps: 300 }), tagged("other.example", { value: "x y" }), tagged("other.example", { value: undefined }), network("b.example", { publicBps: 800 }), network("b.example", { reward: "none" }), network("b.example", { publicBps: 0 }), network("b.example", { reward: "gold" })]) expect((await add(p)).statusCode, JSON.stringify(p)).toBe(400);
  expect((await q(pool, "select count(*) n from brands"))[0].n).toBe(0);
  const founder = await login(); await founder.call("POST", "/v1/studio/brand", { name: "Mine", tagline: "A fine thing", category: "food", palette: 1, websiteUrl: "https://mine.example/" });
  expect((await founder.call("POST", "/v1/studio/connect", { method: "tag", settings: { value: "mine-21" } })).statusCode).toBe(400);
  await expect(pool.query("update brands set reward = 'points' where name = 'Mine'")).rejects.toThrow("brands_reward_partner");
});

test("Amazon: our ID on every link, no prices, nothing in the app, and nobody is tracked", async () => {
  const priced = (await admin.call("POST", "/v1/admin/deals", { text: "Fan ₹1,299 https://www.amazon.in/dp/B0FAN" })).json().id, pd = (await admin.call("GET", "/v1/admin/deals")).json().deals.find((x: any) => x.id === priced), send = (title: string) => admin.call("POST", `/v1/admin/deals/${priced}/publish`, { rev: pd.rev, title, url: pd.url, pricePaise: null, wasPaise: null, code: null, days: 3 });
  expect((await send("Fan ₹1,299")).statusCode).toBe(400); expect((await send("Fan Rs. 1299/-")).statusCode).toBe(400); expect((await send("Fan with 3 speeds")).statusCode).toBe(200);
  await pool.query("update deals set title = 'Fan at ₹1,299 only' where id = $1", [priced]); expect((await inShop(priced)).title).toBe("Fan at only"); // a short link that turned out to be Amazon
  const id = await deal("Kettle\n₹999 https://www.amazon.in/dp/B0KETTLE?tag=loot-21&th=1"), plain = (await app.inject({ method: "POST", url: `/v1/deals/${id}/visit`, payload: {} })).json();
  expect(plain.url).toBe("https://www.amazon.in/dp/B0KETTLE?tag=loot-21&th=1"); expect(await inShop(id)).toMatchObject({ store: null, pricePaise: null }); // not set up yet
  const a = (await add(tagged("amazon.in"))).json(), [o] = await q(pool, "select id from offers where brand_id = $1", [a.id]), me = await login(); expect(a.secret).toBeNull();
  expect((await admin.call("POST", `/v1/admin/brands/${a.id}/connect/test`, {})).statusCode).toBe(400);
  expect((await me.call("POST", "/v1/clicks", { offerId: o.id })).json()).toEqual({ url: "https://www.amazon.in/?tag=mine-21", code: null });
  expect(await inShop(id)).toMatchObject({ pricePaise: null, wasPaise: null, store: { reward: "none", bps: 0, tracked: true } });
  expect((await me.call("POST", `/v1/deals/${id}/visit`, {})).json().url).toBe("https://www.amazon.in/dp/B0KETTLE?th=1&tag=mine-21");
  expect(await q(pool, "select distinct user_id from clicks where brand_id = $1", [a.id])).toEqual([{ user_id: null }]); expect((await me.call("GET", "/v1/visits")).json().visits).toEqual([]);
  // The app never sees it, and can't open it by asking directly.
  expect(await inShop(id, PHONE)).toBeUndefined(); expect((await me.call("POST", `/v1/deals/${id}/visit`, {}, PHONE)).statusCode).toBe(404); expect((await me.call("POST", "/v1/clicks", { offerId: o.id }, PHONE)).statusCode).toBe(409); expect((await app.inject({ url: `/v1/brands/${a.slug}`, headers: PHONE })).statusCode).toBe(404);
  const feed = async (headers = {}) => (await app.inject({ url: "/v1/offers?kind=partner", headers })).json().items.map((i: any) => i.brand.slug); expect(await feed()).toContain(a.slug); expect(await feed(PHONE)).not.toContain(a.slug);
  await me.call("POST", `/v1/brands/${a.slug}/save`, { on: true }); expect((await me.call("GET", "/v1/backed")).json().saved).toHaveLength(1); expect((await me.call("GET", "/v1/backed", undefined, PHONE)).json().saved).toHaveLength(0);
  expect((await app.inject(`/v1/postback/${a.id}?token=&oid=1&amount=5`)).statusCode).toBe(401);
});

test("cash: the shopper gets their part, we keep ours, and a new rate leaves old visits alone", async () => {
  const s = await store(network("ajio.example")), me = await login(), sub = await s.visit(me), revenue = async () => (await q(pool, "select coalesce(sum(e.amount_paise),0)::bigint b from entries e join accounts a on a.id = e.account_id where a.kind = 'platform_revenue'"))[0].b, before = await revenue();
  expect((await admin.call("POST", `/v1/admin/partners/${s.id}/rates`, { commissionBps: 300, publicBps: 400 })).statusCode).toBe(400); expect((await me.call("POST", `/v1/admin/partners/${s.id}/rates`, { commissionBps: 300, publicBps: 200 })).statusCode).toBe(403);
  expect((await admin.call("POST", `/v1/admin/partners/${s.id}/rates`, { commissionBps: 300, publicBps: 200 })).statusCode).toBe(200);
  await s.post({ sub, oid: "A", sale: "1000" }); await s.post({ sub: await s.visit(me), oid: "B", sale: "1000" }); expect((await wallet(me)).pendingPaise).toBe(50_00 + 20_00);
  await release(s.id); expect(await wallet(me)).toMatchObject({ pendingPaise: 70_00, availablePaise: 0 }); // the network hasn't paid
  await s.pay(100_00); await release(s.id); expect(await wallet(me)).toMatchObject({ pendingPaise: 0, availablePaise: 70_00, earnedPaise: 70_00, points: { availablePaise: 0 } }); expect((await revenue()) - before).toBe(20_00 + 10_00); await ledgerIsSound();
});

test("a store that gives nothing still earns us commission", async () => {
  const s = await store(network("plain.example", { reward: "none", publicBps: 0 })), me = await login();
  await s.post({ sub: await s.visit(me), oid: "A", sale: "1000" }); expect(await q(pool, "select user_id, cashback_paise c, platform_paise p from conversions where brand_id = $1", [s.id])).toEqual([{ user_id: null, c: 0, p: 70_00 }]);
  expect((await wallet(me)).conversions).toEqual([]); await ledgerIsSound();
});

test("a deal counts as a visit only where the network takes product links", async () => {
  const s = await store(network("myntra.example")), me = await login(), id = await deal("Tee ₹499 https://www.myntra.example/tee/9?utm_source=loot&size=M"), mob = await deal("Jeans ₹899 https://m.myntra.example/jeans");
  expect(await inShop(id)).toMatchObject({ pricePaise: 499_00, store: { slug: s.slug, reward: "cash", bps: 500, tracked: true } }); expect((await inShop(mob)).store?.slug).toBe(s.slug);
  const url = new URL((await me.call("POST", `/v1/deals/${id}/visit`, {})).json().url); expect(url.searchParams.get("u")).toBe("https://www.myntra.example/tee/9?size=M");
  await s.post({ sub: url.searchParams.get("sub")!, oid: "A", sale: "499" }); expect((await wallet(me)).pendingPaise).toBe(24_95);
  const flat = await store(network("flat.example", { template: "https://net.example/c?sub={click}" })), f = await deal("Mug ₹99 https://flat.example/mug"); expect((await inShop(f)).store).toMatchObject({ slug: flat.slug, tracked: false }); expect((await me.call("POST", `/v1/deals/${f}/visit`, {})).json().url).toBe("https://flat.example/mug");
  await admin.call("POST", `/v1/admin/brands/${s.id}/status`, { status: "suspended", reason: "Under review" }); expect((await inShop(id)).store).toBeNull();
  await admin.call("POST", `/v1/admin/deals/${id}/remove`, {}); expect((await me.call("POST", `/v1/deals/${id}/visit`, {})).statusCode).toBe(404); await ledgerIsSound();
});

test("points: earned, cancelled and unlocked like cash, but never mixed with it", async () => {
  const s = await store(network("flipkart.example", { reward: "points" })), me = await login(), sub = await s.visit(me);
  await Promise.all(Array.from({ length: 8 }, () => s.post({ sub, oid: "A", sale: "2999.50" }))); expect(await wallet(me)).toMatchObject({ pendingPaise: 0, points: { pendingPaise: 149_00, availablePaise: 0 } });
  await s.post({ sub, oid: "B", sale: "2000" }); await Promise.all([s.post({ sub, oid: "B", sale: "2000", status: "rejected" }), s.post({ sub, oid: "B", sale: "2000", status: "rejected" })]); expect((await wallet(me)).points.pendingPaise).toBe(149_00); await ledgerIsSound();
  // A missing order that our team approves is paid in points too.
  const [k] = (await (async () => { await s.visit(me); return (await me.call("GET", "/v1/visits")).json().visits; })()); await me.call("POST", "/v1/missing", { clickId: k.clickId, orderRef: "M", amountPaise: 1000_00 });
  const [m] = await q(pool, "select id from missing_orders where user_id = $1", [me.user.id]); expect((await admin.call("POST", `/v1/admin/missing/${m.id}`, { approve: true, code: "payment_seen" })).statusCode).toBe(200); expect((await wallet(me)).points.pendingPaise).toBe(199_00);
  await release(s.id); expect((await wallet(me)).points.availablePaise).toBe(0); await s.pay(1000_00); await Promise.all([release(s.id), confirmDue(), confirmDue()]);
  const w = await wallet(me); expect(w).toMatchObject({ pendingPaise: 0, availablePaise: 0, earnedPaise: 0, points: { pendingPaise: 0, availablePaise: 199_00 } }); expect(w.conversions[0]).toMatchObject({ reward: "points", partner: true });
  expect((await me.call("POST", "/v1/payouts", { amountPaise: 100_00, upi: "me@bank" }, { "idempotency-key": "cash-out-1" })).statusCode).toBe(400);
  while (await deliverInApp()); const said = (await me.call("GET", "/v1/notifications")).json().items.map((i: any) => i.title); expect(said).toContain("149 points unlocked"); expect(said.join()).not.toContain("₹");
  await ledgerIsSound();
});

test("gift cards: one per request, never more than they have, and the code stays private", async () => {
  const s = await store(network("cards.example", { reward: "points", commissionBps: 1000, publicBps: 1000 })), me = await login(), other = await login();
  await s.post({ sub: await s.visit(me), oid: "A", sale: "3500" }); await s.pay(5000_00); await release(s.id);
  const ask = (amountPaise: number, key: string, shop = "Flipkart", who = me) => who.call("POST", "/v1/gifts", { amountPaise, shop }, { "idempotency-key": key });
  for (const [a, shop] of [[50_00, "Flipkart"], [150_00, "Flipkart"], [400_00, "Flipkart"], [100_00, "Anything"]] as const) expect((await ask(a, `bad-key-${a}`, shop)).statusCode).toBe(400);
  const same = await Promise.all(Array.from({ length: 6 }, () => ask(100_00, "one-request"))); expect(new Set(same.map((r) => r.json().id)).size).toBe(1); expect((await wallet(me)).points.availablePaise).toBe(250_00); expect((await ask(200_00, "one-request")).statusCode).toBe(409);
  const race = await Promise.all(Array.from({ length: 6 }, (_, i) => ask(200_00, `race-key-${i}`))); expect(race.filter((r) => r.statusCode === 200)).toHaveLength(1); expect((await wallet(me)).points.availablePaise).toBe(50_00); await ledgerIsSound();
  const id = same[0]!.json().id, second = race.find((r) => r.statusCode === 200)!.json().id, settle = (g: string, d: object, who = admin) => who.call("POST", `/v1/admin/gifts/${g}/settle`, d), CODE = "FKGC-1234-5678 PIN 9090";
  expect((await admin.call("GET", "/v1/admin/queue")).json().gifts).toHaveLength(2); expect((await settle(id, { status: "sent", code: CODE }, me)).statusCode).toBe(403); expect((await me.call("POST", `/v1/gifts/${id}/code`, {})).statusCode).toBe(404);
  expect((await me.call("POST", "/v1/account/delete", { lose: 50_00 })).statusCode).toBe(409); // cards still on their way
  expect((await Promise.all(Array.from({ length: 5 }, () => settle(id, { status: "sent", code: CODE })))).map((r) => r.statusCode).sort()).toEqual([200, 409, 409, 409, 409]);
  expect((await Promise.all([settle(second, { status: "failed", note: "Sold out today." }), settle(second, { status: "failed", note: "Sold out today." })])).map((r) => r.statusCode).sort()).toEqual([200, 409]); expect((await wallet(me)).points.availablePaise).toBe(250_00); await ledgerIsSound();
  const seen = await me.call("POST", `/v1/gifts/${id}/code`, {}); expect(seen.json()).toEqual({ code: CODE }); expect(seen.headers["cache-control"]).toBe("no-store"); expect((await other.call("POST", `/v1/gifts/${id}/code`, {})).statusCode).toBe(404);
  while (await deliverInApp()); const kept = JSON.stringify([await q(pool, "select data from events"), await q(pool, "select * from notifications"), await q(pool, "select data from audit_log"), (await wallet(me)), (await me.call("GET", "/v1/account/export")).json(), (await admin.call("GET", "/v1/admin/queue")).json()]); expect(kept).not.toContain("1234-5678"); expect(kept).toContain("Sold out today.");
  expect(render("gift.sent", { shop: "Flipkart", paise: 100_00 }).title).toBe("Your ₹100 Flipkart gift card is ready");
  // Leaving gives up points as well as money, and they have to agree to the exact amount.
  expect((await me.call("GET", "/v1/account/leaving")).json()).toEqual({ availablePaise: 0, pendingPaise: 0, pointsPaise: 250_00 }); expect((await me.call("POST", "/v1/account/delete", { lose: 0 })).statusCode).toBe(409); expect((await me.call("POST", "/v1/account/delete", { lose: 250_00 })).statusCode).toBe(200);
  expect((await q(pool, "select count(*) n from gift_cards where user_id = $1 and code_enc is not null", [me.user.id]))[0].n).toBe(0); await ledgerIsSound();
});
