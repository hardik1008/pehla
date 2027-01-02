import { afterAll, beforeAll, expect, test } from "vitest";
import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { bpsForFlat, splitOrder } from "@cashvapas/shared";
import { buildApp } from "../src/app";
import { pool, q } from "../src/db";
import { balance } from "../src/ledger";
import { migrate } from "../src/migrate";
import { confirmDue } from "../src/rewards";
import { watchRisk } from "../src/risk";

// Offer rules, items, handovers, sales a seller starts, replaced codes, and how our team decides things.
let app: FastifyInstance, boss: Me, n = 0;
beforeAll(async () => {
  if (!/test/.test(process.env.DATABASE_URL!)) throw new Error("refusing to wipe a database without 'test' in its name");
  await pool.query("drop schema public cascade; create schema public");
  await migrate(); app = await buildApp(); boss = await login("admin@campus.example");
});
afterAll(async () => { await app.close(); await pool.end(); });
type Me = Awaited<ReturnType<typeof login>>;
async function login(email = `p${++n}@mail.example`) {
  const remoteAddress = `10.3.${++n >> 8}.${n & 255}`, { devCode, challengeId } = (await app.inject({ method: "POST", url: "/v1/auth/code", payload: { email }, remoteAddress })).json();
  const { user, token } = (await app.inject({ method: "POST", url: "/v1/auth/verify", payload: { challengeId, code: devCode }, headers: { "x-client": "mobile" }, remoteAddress })).json();
  return { user, email, call: (method: any, url: string, payload?: any) => app.inject({ method, url, payload, remoteAddress, headers: { authorization: `Bearer ${token}` } }) };
}
async function ledgerIsSound() {
  expect((await q(pool, "select coalesce(sum(amount_paise),0)::bigint s from entries"))[0]!.s).toBe(0);
  expect(await q(pool, "select a.id from accounts a left join entries e on e.account_id = a.id where a.kind in ('user_pending','user_available','brand_funds') group by a.id having a.balance_paise <> coalesce(sum(e.amount_paise),0)")).toEqual([]);
  return true;
}
const ok = async (r: Promise<any>) => { const x = await r; expect(x.statusCode, x.body).toBe(200); return x.json(); };
const OFFER = { title: "Cashback on all", landingUrl: "https://wa.me/919811122233", publicBps: 1000, memberBps: 1000, sharerBps: 500, orderCapPaise: 1000_00, holdDays: 7, budgetPaise: 5000_00 };
async function stall(o: { offer?: object; funds?: number; live?: boolean } = {}) {
  const owner = await login(), name = `Stall ${++n}`, brand = (await ok(owner.call("POST", "/v1/studio/brand", { name, tagline: "A fine stall", category: "food", palette: 1, websiteUrl: "https://wa.me/919811122233", sells: ["person"] }))).id as string;
  const offer = (await ok(owner.call("POST", "/v1/studio/offers", { ...OFFER, ...o.offer }))).id as string;
  await ok(owner.call("POST", "/v1/studio/connect", { method: "manual", settings: { channel: "whatsapp", handle: "9811122233" } }));
  await pool.query("update connections set status = 'live', certified_at = now() where brand_id = $1", [brand]);
  await ok(boss.call("POST", `/v1/admin/brands/${brand}/status`, { status: "approved" })); if (o.live !== false) await ok(boss.call("POST", `/v1/admin/offers/${offer}/status`, { status: "live" }));
  await ok(boss.call("POST", `/v1/admin/brands/${brand}/funds`, { amountPaise: o.funds ?? 1000_00, reference: `BANK ${++n}` }));
  const p = await ok(owner.call("POST", "/v1/studio/places", { name: "Main gate" }));
  return { owner, brand, offer, name, slug: (await q(pool, "select slug from brands where id = $1", [brand]))[0]!.slug as string, place: p.code as string, placeId: p.id as string };
}
type Stall = Awaited<ReturnType<typeof stall>>;
const item = async (s: Stall, name: string, pricePaise: number | null, more = {}) => (await ok(s.owner.call("POST", "/v1/studio/products", { name, about: "", kind: "product", pricePaise, photo: null, url: null, available: true, ...more }))).id as string;
const order = (s: Stall, who: Me, amountPaise: number, more = {}) => who.call("POST", `/v1/at/${s.place}/orders`, { offerId: s.offer, amountPaise, key: randomUUID(), ...more });
const confirm = (who: Me, id: string, amountPaise: number, later = false) => who.call("POST", `/v1/studio/place-orders/${id}/confirm`, { amountPaise, later });
const mine = async (who: Me, id: string) => ok(who.call("GET", `/v1/place-orders/${id}`));
const waiting = (who: Me) => balance(pool, "user_pending", who.user.id), funds = (s: Stall) => balance(pool, "brand_funds", s.brand);
async function hire(s: Stall) { const w = await login(); await s.owner.call("POST", "/v1/studio/team", { email: w.email }); const [i] = (await w.call("GET", "/v1/studio")).json().invites; await w.call("POST", `/v1/studio/invites/${i.id}`, { accept: true }); return w; }
const bill = (who: Me, s: Stall, b: object) => who.call("POST", "/v1/studio/bills", { offerId: s.offer, ...b });
const secret = (url: string) => url.split("/").pop()!;
const actions = async (s: Stall) => (await q(pool, "select action from brand_activity where brand_id = $1 order by id", [s.brand])).map((r) => r.action);

test("a fixed reward and a smallest bill, worked out the same way every time", () => {
  const t = { userBps: 2000, sharerBps: 500, platformBps: 200, orderCapPaise: 1000_00, minOrderPaise: 250_00, flatPaise: 50_00 };
  expect(splitOrder(249_99, t)).toMatchObject({ cashback: 0, sharer: 0 }); expect(splitOrder(250_00, t)).toMatchObject({ cashback: 50_00, sharer: 12_50 }); expect(splitOrder(5000_00, t)).toMatchObject({ cashback: 50_00 });
  expect(splitOrder(300_00, { ...t, userBps: 0 })).toMatchObject({ cashback: 0 }); expect(splitOrder(300_00, { ...t, flatPaise: null })).toMatchObject({ cashback: 60_00 });
  // The percentage it carries always covers it, so what we set aside is never too little.
  for (let i = 0; i < 2000; i++) { const min = 100_00 + Math.floor(Math.random() * 1e6), flat = 10_00 + Math.floor(Math.random() * (min * 0.6)), bps = bpsForFlat(flat, min); expect(splitOrder(min, { ...t, userBps: bps, minOrderPaise: min, flatPaise: flat, orderCapPaise: 1e9 }).cashback).toBe(flat); }
});
test("an offer with a fixed reward and a smallest bill, from the form to the ledger", async () => {
  const s = await stall({ offer: { minOrderPaise: 250_00, flatPaise: 50_00 } }), b = await login(), page = await ok(b.call("GET", `/v1/at/${s.place}`));
  expect(page.offers[0]).toMatchObject({ minOrderPaise: 250_00, flatPaise: 50_00, publicBps: 2000, version: 1 });
  const low = await order(s, b, 249_00); expect([low.statusCode, low.json().message]).toEqual([400, "This offer starts at ₹250. Your bill is ₹249."]);
  const { id } = await ok(order(s, b, 400_00)); expect((await mine(b, id)).cashback.paise).toBe(50_00); await ok(confirm(s.owner, id, 400_00)); expect(await waiting(b)).toBe(50_00);
  // A refund that takes the bill under the smallest amount takes the reward with it.
  const before = await funds(s); await ok(s.owner.call("POST", `/v1/studio/place-orders/${id}/return`, { key: randomUUID(), amountPaise: 200_00 })); expect(await waiting(b)).toBe(0); expect(await funds(s)).toBeGreaterThan(before); await ledgerIsSound();
  const bad = async (o: object) => (await s.owner.call("POST", "/v1/studio/offers", { ...OFFER, ...o })).json().message;
  expect(await bad({ flatPaise: 50_00 })).toContain("smallest bill for a fixed reward"); expect(await bad({ flatPaise: 90_00, minOrderPaise: 100_00 })).toContain("at most 70%"); expect(await bad({ minOrderPaise: 2000_00 })).toContain("can’t be more");
  expect(await bad({ startsAt: "2027-05-01T00:00:00Z", endsAt: "2027-04-01T00:00:00Z" })).toContain("after it starts");
});
test("terms are kept as they were, and a visit holds on to the ones it was shown", async () => {
  const s = await stall(), b = await login(), { id } = await ok(order(s, b, 500_00));
  expect(await ok(s.owner.call("POST", `/v1/studio/offers/${s.offer}`, { ...OFFER, publicBps: 300, memberBps: 300 }))).toBeTruthy();
  const kept = await q(pool, "select version, terms from offer_terms where offer_id = $1 order by version", [s.offer]); expect(kept.map((k) => [k.version, k.terms.publicBps])).toEqual([[1, 1000], [2, 300]]);
  await expect(pool.query("update offer_terms set terms = '{}' where offer_id = $1", [s.offer])).rejects.toThrow(); await expect(pool.query("delete from offer_terms where offer_id = $1", [s.offer])).rejects.toThrow();
  await ok(confirm(s.owner, id, 500_00)); expect(await waiting(b)).toBe(50_00); // the old promise
  expect((await q(pool, "select k.offer_version from orders o join clicks k on k.id = o.click_id where o.id = $1", [id]))[0]!.offer_version).toBe(1);
  await ok(boss.call("POST", `/v1/admin/offers/${s.offer}/status`, { status: "live" })); const c = await login();
  expect((await order(s, c, 500_00, { version: 1 })).json().code).toBe("terms_changed"); await ok(order(s, c, 500_00, { version: 2 }));
  await pool.query("update offers set score = score + 1, spent_paise = spent_paise where id = $1", [s.offer]); expect((await q(pool, "select version from offers where id = $1", [s.offer]))[0]!.version).toBe(2); // only terms count
});
test("an offer waits for its start date, and can be a draft, put away and brought back", async () => {
  const s = await stall({ offer: { startsAt: new Date(Date.now() + 864e5).toISOString() } }), b = await login(), shown = async () => (await ok(b.call("GET", `/v1/brands/${s.slug}`))).offers.length;
  expect(await shown()).toBe(0); expect((await order(s, b, 300_00)).statusCode).toBeGreaterThanOrEqual(400);
  await pool.query("update offers set starts_at = now() - interval '1 minute' where id = $1", [s.offer]); expect(await shown()).toBe(1);
  const { id } = await ok(s.owner.call("POST", "/v1/studio/offers", { ...OFFER, title: "Not yet ready", draft: true })), status = async () => (await q(pool, "select status from offers where id = $1", [id]))[0]!.status;
  expect(await status()).toBe("draft"); expect((await ok(boss.call("GET", "/v1/admin/queue"))).offers.some((o: any) => o.id === id)).toBe(false); expect((await boss.call("POST", `/v1/admin/offers/${id}/status`, { status: "live" })).statusCode).toBe(404);
  expect((await s.owner.call("POST", `/v1/studio/offers/${id}/status`, { status: "live" })).statusCode).toBe(409);
  await ok(s.owner.call("POST", `/v1/studio/offers/${id}`, { ...OFFER, title: "Ready now" })); expect(await status()).toBe("review");
  expect((await boss.call("POST", `/v1/admin/offers/${id}/status`, { status: "rejected" })).json().message).toContain("Say why"); await ok(boss.call("POST", `/v1/admin/offers/${id}/status`, { status: "rejected", reason: "The title doesn’t say what it’s on." }));
  expect((await ok(s.owner.call("GET", "/v1/studio"))).offers.find((o: any) => o.id === id)).toMatchObject({ status: "rejected", reason: "The title doesn’t say what it’s on." });
  await ok(s.owner.call("POST", `/v1/studio/offers/${s.offer}/status`, { status: "archived" })); expect(await shown()).toBe(0); expect((await order(s, b, 300_00)).statusCode).toBeGreaterThanOrEqual(400);
  expect(await actions(s)).toEqual(expect.arrayContaining(["page.sent", "offer.added", "offer.changed", "offer.archived", "place.added", "store.connected"]));
});
test("bills made from items are priced here, and an offer on chosen items covers only those", async () => {
  const s = await stall(), b = await login(), dosa = await item(s, "Masala dosa", 80_00), chai = await item(s, "Chai", 20_00), free = await item(s, "Ask for price", null), off = await item(s, "Sold out", 50_00, { available: false }), hid = await item(s, "Not out yet", 50_00, { state: "draft" });
  const page = await ok(b.call("GET", `/v1/at/${s.place}`)); expect(page.items.map((i: any) => i.id).sort()).toEqual([dosa, chai].sort());
  for (const p of [free, off, hid, (await (async () => { const x = await stall(); return item(x, "Someone else’s", 10_00); })())]) expect((await order(s, b, 50_00, { items: [{ productId: p, qty: 1 }] })).json().code).toBe("item_gone");
  expect((await order(s, b, 1_00, { items: [{ productId: dosa, qty: 2 }] })).json().code).toBe("price_changed"); // a phone can't name its own price
  expect((await order(s, b, 160_00, { items: [{ productId: dosa, qty: 1 }, { productId: dosa, qty: 1 }] })).statusCode).toBe(400); expect((await order(s, b, 80_00, { items: [{ productId: dosa, qty: 0 }] })).statusCode).toBe(400);
  const { id } = await ok(order(s, b, 180_00, { items: [{ productId: dosa, qty: 2 }, { productId: chai, qty: 1 }] })); expect((await mine(b, id)).items.map((i: any) => [i.name, i.qty, i.pricePaise, i.handed])).toEqual([["Masala dosa", 2, 80_00, 0], ["Chai", 1, 20_00, 0]]);
  await ok(confirm(s.owner, id, 180_00)); expect(await waiting(b)).toBe(18_00);
  const c = await login(); await ok(s.owner.call("POST", `/v1/studio/offers/${s.offer}`, { ...OFFER, productIds: [dosa] })); await ok(boss.call("POST", `/v1/admin/offers/${s.offer}/status`, { status: "live" }));
  expect((await order(s, c, 100_00)).json().message).toContain("only for some items"); expect((await order(s, c, 100_00, { items: [{ productId: dosa, qty: 1 }, { productId: chai, qty: 1 }] })).json().message).toContain("doesn’t cover Chai"); await ok(order(s, c, 80_00, { items: [{ productId: dosa, qty: 1 }] }));
  const contact = { sells: ["person"], phone: null, whatsapp: null, instagram: null, contactEmail: null, serviceArea: "", hours: null, billBy: "items" }; await ok(s.owner.call("POST", "/v1/studio/brand/contact", contact));
  const d = await login(); expect((await ok(d.call("GET", `/v1/at/${s.place}`))).itemsOnly).toBe(true); expect((await order(s, d, 100_00)).json().message).toContain("doesn’t take typed amounts");
  const t = await stall(); expect((await t.owner.call("POST", `/v1/studio/offers/${t.offer}`, { ...OFFER, productIds: [dosa] })).json().message).toContain("isn’t on your list"); expect((await t.owner.call("POST", "/v1/studio/brand/contact", contact)).json().message).toContain("Add at least one product");
});
test("money first, goods later: cashback waits until it’s handed over, in parts if need be", async () => {
  const s = await stall(), b = await login(), a = await item(s, "Poster", 100_00), c = await item(s, "Badge", 50_00), { id } = await ok(order(s, b, 250_00, { items: [{ productId: a, qty: 2 }, { productId: c, qty: 1 }] }));
  expect((await s.owner.call("POST", `/v1/studio/place-orders/${id}/handed`, {})).json().code).toBe("not_accepted"); expect((await b.call("POST", `/v1/place-orders/${id}/got`, {})).json().code).toBe("not_accepted");
  await ok(confirm(s.owner, id, 250_00, true)); expect(await mine(b, id)).toMatchObject({ payment: "received", handover: "none", status: "accepted", can: { hand: true }, cashback: { status: "pending" } });
  const due = () => pool.query("update conversions set confirm_at = now() where brand_id = $1", [s.brand]); await due(); await confirmDue(); expect((await mine(b, id)).cashback.status).toBe("pending"); // the day passed, and they still have nothing
  const [p, g] = (await mine(b, id)).items; expect((await s.owner.call("POST", `/v1/studio/place-orders/${id}/handed`, { items: [{ id: p.id, handed: 3 }] })).json().message).toContain("only bought 2");
  const part = () => s.owner.call("POST", `/v1/studio/place-orders/${id}/handed`, { items: [{ id: p.id, handed: 1 }] }); expect((await Promise.all([part(), part(), part()])).map((r) => r.json().handover)).toEqual(["part", "part", "part"]);
  expect((await q(pool, "select count(*) n from order_events where order_id = $1 and what = 'handed'", [id]))[0]!.n).toBe(1); await confirmDue(); expect((await mine(b, id)).cashback.status).toBe("pending");
  await Promise.all([ok(b.call("POST", `/v1/place-orders/${id}/got`, {})), ok(s.owner.call("POST", `/v1/studio/place-orders/${id}/handed`, { items: [{ id: p.id, handed: 2 }, { id: g.id, handed: 1 }] }))]);
  expect(await mine(b, id)).toMatchObject({ handover: "done", can: { hand: false } }); await confirmDue(); expect((await mine(b, id)).cashback.status).toBe("confirmed");
  const other = await stall(); expect((await other.owner.call("POST", `/v1/studio/place-orders/${id}/handed`, {})).statusCode).toBe(404); expect((await (await login()).call("POST", `/v1/place-orders/${id}/got`, {})).statusCode).toBe(404);
  // Paid, then the goods never came: it's returned like any other order, and the money goes back.
  const d = await login(), x = await ok(order(s, d, 100_00)); await ok(confirm(s.owner, x.id, 100_00, true)); await ok(s.owner.call("POST", `/v1/studio/place-orders/${x.id}/return`, { key: randomUUID() })); expect(await waiting(d)).toBe(0); expect((await mine(d, x.id)).handover).toBe("returned"); await ledgerIsSound();
});
test("a sale the seller starts needs the customer’s yes and then the seller’s, once", async () => {
  const s = await stall(), w = await hire(s), b = await login(), c = await login(), made = await ok(bill(w, s, { amountPaise: 300_00 })), t = secret(made.url);
  expect(made.url).toMatch(/\/bill\/[\w-]{32}$/); expect((await q(pool, "select count(*) n from bills where token_hash::text like '%' || $1 || '%'", [t]))[0]!.n).toBe(0); expect((await ok(w.call("GET", `/v1/studio/bills/${made.id}`))).status).toBe("open");
  const seen = await ok(app.inject({ method: "GET", url: `/v1/bills/${t}` })); expect(seen).toMatchObject({ amountPaise: 300_00, brand: { name: s.name }, offer: { publicBps: 1000, version: 1 }, orderId: null });
  const yes = (who: Me, version = 1) => who.call("POST", `/v1/bills/${t}/approve`, { version });
  expect((await app.inject({ method: "POST", url: `/v1/bills/${t}/approve`, payload: { version: 1 } })).statusCode).toBe(401); expect((await yes(b, 9)).json().code).toBe("terms_changed");
  for (const who of [w, s.owner]) expect((await yes(who)).statusCode).toBe(409); // not for themselves
  const all = await Promise.all([yes(b), yes(b), yes(b), yes(c), yes(c)]), good = all.filter((r) => r.statusCode === 200), ids = new Set(good.map((r) => r.json().id)); expect(ids.size).toBe(1); expect(all.filter((r) => r.statusCode === 409).every((r) => r.json().code === "used")).toBe(true);
  const id = [...ids][0], winner = (await q(pool, "select user_id from orders where id = $1", [id]))[0]!.user_id === b.user.id ? b : c, loser = winner === b ? c : b;
  expect((await loser.call("GET", `/v1/bills/${t}`)).json().code).toBe("used"); expect((await ok(winner.call("GET", `/v1/bills/${t}`))).orderId).toBe(id);
  expect(await mine(winner, id)).toMatchObject({ status: "waiting", payment: "none", startedBySeller: true, cashback: { status: "none" } }); expect(await waiting(winner)).toBe(0);
  expect(await ok(w.call("GET", `/v1/studio/bills/${made.id}`))).toMatchObject({ status: "approved", orderId: id }); expect((await w.call("POST", `/v1/studio/bills/${made.id}/cancel`, {})).json().code).toBe("used");
  await ok(confirm(w, id, 300_00)); expect(await waiting(winner)).toBe(30_00);
  const log = await q(pool, "select what, actor_id from order_events where order_id = $1 order by id", [id]); expect(log.map((e) => e.what)).toEqual(["started", "placed", "confirmed"]); expect(log.map((e) => e.actor_id)).toEqual([w.user.id, winner.user.id, w.user.id]); // who started it, who agreed, who took the money
  await ledgerIsSound();
});
test("a seller’s bill runs out, can be dropped, and follows the offer’s rules", async () => {
  const s = await stall({ offer: { minOrderPaise: 200_00 } }), b = await login(), a = await item(s, "Cap", 250_00);
  expect((await bill(s.owner, s, { amountPaise: 100_00 })).json().message).toContain("starts at ₹200"); expect((await bill(s.owner, s, {})).statusCode).toBe(400); expect((await bill((await stall()).owner, s, { amountPaise: 300_00 })).json().code).toBe("closed");
  const go = (url: string) => b.call("POST", `/v1/bills/${secret(url)}/approve`, { version: 1 }), one = await ok(bill(s.owner, s, { items: [{ productId: a, qty: 2 }] })); expect((await ok(b.call("GET", `/v1/bills/${secret(one.url)}`)))).toMatchObject({ amountPaise: 500_00, items: [{ name: "Cap", qty: 2 }] });
  await pool.query("update bills set expires_at = now() - interval '1 second' where id = $1", [one.id]); expect((await go(one.url)).json().message).toContain("run out"); expect((await ok(s.owner.call("GET", `/v1/studio/bills/${one.id}`))).status).toBe("expired");
  const two = await ok(bill(s.owner, s, { amountPaise: 300_00 })); await ok(s.owner.call("POST", `/v1/studio/bills/${two.id}/cancel`, {})); await ok(s.owner.call("POST", `/v1/studio/bills/${two.id}/cancel`, {})); expect((await go(two.url)).statusCode).toBe(404);
  expect((await b.call("GET", `/v1/bills/${"x".repeat(32)}`)).statusCode).toBe(404); expect((await b.call("GET", "/v1/bills/short")).statusCode).toBe(400);
  const three = await ok(bill(s.owner, s, { amountPaise: 300_00 })); await ok(s.owner.call("POST", `/v1/studio/offers/${s.offer}/status`, { status: "paused" })); expect((await ok(b.call("GET", `/v1/bills/${secret(three.url)}`))).offer).toBeNull(); expect((await go(three.url)).statusCode).toBeGreaterThanOrEqual(400); await ok(s.owner.call("POST", `/v1/studio/offers/${s.offer}/status`, { status: "live" }));
  const four = await ok(bill(s.owner, s, { amountPaise: 300_00 })); await ok(boss.call("POST", `/v1/admin/brands/${s.brand}/status`, { status: "suspended", reason: "Under review" })); expect((await go(four.url)).statusCode).toBeGreaterThanOrEqual(400); expect((await b.call("GET", `/v1/bills/${secret(four.url)}`)).statusCode).toBe(404);
  expect((await q(pool, "select count(*) n from orders where brand_id = $1", [s.brand]))[0]!.n).toBe(0);
});
test("a replaced code stops at once, says so, and can’t come back", async () => {
  const s = await stall(), w = await hire(s), b = await login(), { id } = await ok(order(s, b, 300_00)), r = await ok(s.owner.call("POST", `/v1/studio/places/${s.placeId}/code`, {}));
  expect(r.code).not.toBe(s.place); const old = await b.call("GET", `/v1/at/${s.place}`); expect([old.statusCode, old.json().message]).toEqual([404, "The seller replaced this code. Ask them for the new one."]); expect((await order(s, await login(), 300_00)).statusCode).toBe(404);
  expect((await ok(b.call("GET", `/v1/at/${r.code}`))).place).toBe("Main gate"); await ok(confirm(s.owner, id, 300_00)); expect(await waiting(b)).toBe(30_00); // an order already made carries on
  expect((await w.call("POST", `/v1/studio/places/${s.placeId}/code`, {})).json().code).toBe("owner_only"); expect((await (await stall()).owner.call("POST", `/v1/studio/places/${s.placeId}/code`, {})).statusCode).toBe(404);
  expect((await ok(s.owner.call("GET", "/v1/studio/places"))).places[0]).toMatchObject({ code: r.code, oldCodes: 1 }); expect(await actions(s)).toContain("place.code"); await expect(pool.query("delete from old_codes")).rejects.toThrow();
});
test("the budget and the money set aside hold when everyone buys at once", async () => {
  const s = await stall({ funds: 100_00 }), buyers = await Promise.all(Array.from({ length: 8 }, () => login())); // 10% + 2% of ₹300 is ₹36, so two fit
  const r = await Promise.all(buyers.map((b) => order(s, b, 300_00))), in_ = r.filter((x) => x.statusCode === 200); expect(in_).toHaveLength(2); expect(r.filter((x) => x.statusCode !== 200).every((x) => x.statusCode < 500)).toBe(true);
  const yes = await Promise.all(in_.map((x) => confirm(s.owner, x.json().id, 300_00))); expect(yes.every((x) => x.statusCode === 200)).toBe(true); expect(await funds(s)).toBe(28_00); await ledgerIsSound();
  const t = await stall({ offer: { budgetPaise: 500_00 }, funds: 5000_00 }); await pool.query("update offers set spent_paise = budget_paise - 8000 where id = $1", [t.offer]); // ₹80 of the budget left
  const k = await Promise.all((await Promise.all(Array.from({ length: 6 }, () => login()))).map((b) => order(t, b, 300_00))); expect(k.filter((x) => x.statusCode === 200)).toHaveLength(2);
  await Promise.all(k.filter((x) => x.statusCode === 200).map((x) => confirm(t.owner, x.json().id, 300_00))); const [o] = await q(pool, "select spent_paise, budget_paise from offers where id = $1", [t.offer]); expect(o!.spent_paise).toBeLessThanOrEqual(o!.budget_paise); await ledgerIsSound();
});
test("the database itself refuses steps that make no sense", async () => {
  const s = await stall(), b = await login(), { id } = await ok(order(s, b, 300_00)); await ok(confirm(s.owner, id, 300_00));
  await expect(pool.query("update orders set status = 'waiting' where id = $1", [id])).rejects.toThrow(); await expect(pool.query("update orders set handover = 'none' where id = $1", [id])).rejects.toThrow();
  await ok(s.owner.call("POST", `/v1/studio/place-orders/${id}/return`, { key: randomUUID() })); await expect(pool.query("update conversions set status = 'confirmed' where brand_id = $1", [s.brand])).rejects.toThrow();
  expect((await ok(b.call("GET", "/v1/my-orders"))).orders[0]).toMatchObject({ brandName: s.name, channel: "stall", reward: "reversed", stallId: id, payment: "returned" }); expect((await ok((await login()).call("GET", "/v1/my-orders"))).orders).toEqual([]);
  expect((await ok(b.call("GET", "/v1/wallet")))).toMatchObject({ reversedPaise: 30_00, redeemedPaise: 0, disputedPaise: 0 });
});
test("an application can be saved, sent back with reasons, sent again and turned down", async () => {
  const u = await login(), other = await login(), data = { name: "Half done", step: 2, sells: ["chat"] }; expect((await ok(u.call("GET", "/v1/studio/draft"))).data).toBeNull(); await ok(u.call("POST", "/v1/studio/draft", { data })); await ok(u.call("POST", "/v1/studio/draft", { data: { ...data, step: 3 } }));
  expect((await ok(u.call("GET", "/v1/studio/draft"))).data.step).toBe(3); expect((await ok(other.call("GET", "/v1/studio/draft"))).data).toBeNull();
  const { id, slug } = await ok(u.call("POST", "/v1/studio/brand", { name: `Half done ${++n}`, tagline: "Nearly there", category: "food", palette: 1, websiteUrl: "https://wa.me/919811122233", sells: ["chat"] })); expect((await ok(u.call("GET", "/v1/studio/draft"))).data).toBeNull();
  const set = (status: string, reason?: string) => boss.call("POST", `/v1/admin/brands/${id}/status`, { status, reason }), state = async () => (await ok(u.call("GET", "/v1/studio"))).brand;
  expect((await set("changes")).statusCode).toBe(400); await ok(set("changes", "Please add a real photo.")); expect(await state()).toMatchObject({ status: "changes", statusReason: "Please add a real photo." }); expect((await u.call("GET", `/v1/brands/${slug}`)).statusCode).toBe(404);
  await ok(u.call("POST", "/v1/studio/brand/send", {})); expect((await state()).status).toBe("review"); await ok(set("rejected", "This isn’t a student startup.")); expect((await u.call("POST", "/v1/studio/brand/send", {})).json().message).toContain("decided not to list");
  await ok(set("approved")); expect((await state()).status).toBe("approved"); expect((await set("changes", "Too late for this")).json().code).toBe("not_allowed"); expect((await set("rejected", "Too late for this")).json().code).toBe("not_allowed");
  const p = await ok(boss.call("GET", `/v1/admin/brands/${id}/profile`)); expect(p.history.map((h: any) => h.reason).filter(Boolean)).toEqual(["This isn’t a student startup.", "Please add a real photo."]);
  await ok(boss.call("POST", `/v1/admin/brands/${id}/placement`, { category: "tech", campus: null, reason: "It’s an app, not food" })); expect((await state()).category).toBe("tech");
});
test("owners choose when their page shows, and how to be reached", async () => {
  const s = await stall(), b = await login(), page = () => b.call("GET", `/v1/brands/${s.slug}`), hours = Array.from({ length: 7 }, () => ["00:00", "23:59"]);
  const c = { sells: ["person", "chat"], phone: "98111 22233", whatsapp: "", instagram: "@my.stall", contactEmail: "hello@stall.example", serviceArea: "North campus", hours, billBy: "any" }; await ok(s.owner.call("POST", "/v1/studio/brand/contact", c));
  expect((await ok(page())).contact).toMatchObject({ sells: ["chat", "person"], phone: "+919811122233", whatsapp: null, instagram: "my.stall", serviceArea: "North campus" }); expect((await s.owner.call("POST", "/v1/studio/brand/contact", { ...c, phone: "12345" })).statusCode).toBe(400);
  const change = (p: object) => s.owner.call("POST", `/v1/studio/places/${s.placeId}`, p); expect((await change({ listed: true })).json().message).toContain("Add the address"); await ok(change({ address: "Gate 2, North campus", hours: [null, null, null, null, null, null, null], listed: true }));
  expect((await ok(page())).places).toEqual([{ name: "Main gate", address: "Gate 2, North campus", hours: [null, null, null, null, null, null, null], openNow: false }]); expect(JSON.stringify((await ok(page())))).not.toContain(s.place); // the code stays at the stall
  const feed = async (x: string) => (await ok(b.call("GET", `/v1/offers?q=${encodeURIComponent(s.name)}&${x}`))).items.length; expect([await feed("sells=person"), await feed("sells=online"), await feed("open=1"), await feed("rate=10"), await feed("rate=11")]).toEqual([1, 0, 1, 1, 0]);
  const { id } = await ok(order(s, b, 300_00)); await ok(s.owner.call("POST", "/v1/studio/brand/listing", { listing: "draft" })); expect((await page()).statusCode).toBe(404); expect(await feed("")).toBe(0); expect((await order(s, await login(), 300_00)).statusCode).toBeGreaterThanOrEqual(400); expect((await b.call("GET", `/v1/at/${s.place}`)).statusCode).toBe(404);
  await ok(confirm(s.owner, id, 300_00)); expect(await waiting(b)).toBe(30_00); await ok(s.owner.call("POST", "/v1/studio/brand/listing", { listing: "published" })); await ok(page()); // what was already sold is unaffected
});
test("menus and events", async () => {
  const s = await stall(), when = (h: number) => new Date(Date.now() + h * 36e5).toISOString(); expect((await s.owner.call("POST", "/v1/studio/products", { name: "Open mic", about: "", kind: "event", pricePaise: 100_00, photo: null, url: null, available: true })).json().message).toContain("when the event starts");
  const e = await item(s, "Open mic", 100_00, { kind: "event", startsAt: when(24), venue: "Main hall" }); await item(s, "Idli", 40_00, { section: "Breakfast" }); await item(s, "Old idea", 40_00, { state: "archived" });
  const shown = async () => (await ok(app.inject({ method: "GET", url: `/v1/brands/${s.slug}` }))).products; expect((await shown()).map((p: any) => [p.name, p.section, p.venue]).sort()).toEqual([["Idli", "Breakfast", ""], ["Open mic", "", "Main hall"]]); expect((await ok(s.owner.call("GET", "/v1/studio/products"))).products).toHaveLength(3);
  await pool.query("update products set starts_at = now() - interval '1 hour' where id = $1", [e]); expect((await shown()).map((p: any) => p.name)).toEqual(["Idli"]); expect((await order(s, await login(), 100_00, { items: [{ productId: e, qty: 1 }] })).json().code).toBe("item_gone");
});
test("messages have someone looking after them, private notes stay private, and each one says how it ended", async () => {
  const u = await login(); await boss.call("POST", "/v1/admin/team", { email: "help@team.example", level: "operations" }); const h = await login("help@team.example");
  const { id } = await ok(u.call("POST", "/v1/support", { topic: "appeal", body: "Please look at this again." })), see = () => ok(h.call("GET", `/v1/admin/support/${id}`));
  await ok(boss.call("POST", `/v1/admin/support/${id}/take`, { on: true })); expect(await see()).toMatchObject({ owner: "admin@campus.example", mine: false }); await ok(h.call("POST", `/v1/admin/support/${id}/take`, { on: true })); expect((await see()).mine).toBe(true);
  await ok(h.call("POST", `/v1/admin/support/${id}`, { note: "Spoke to the seller, looks fine" })); expect((await see()).notes.map((x: any) => x.body)).toEqual(["Spoke to the seller, looks fine"]); const theirs = [await u.call("GET", "/v1/support"), await u.call("GET", `/v1/support/${id}`), await u.call("GET", "/v1/account/export")]; for (const r of theirs) expect(r.body).not.toContain("looks fine");
  await ok(h.call("POST", `/v1/admin/support/${id}`, { body: "We checked it for you." })); expect((await h.call("POST", `/v1/admin/support/${id}`, { close: true })).statusCode).toBe(400); await ok(h.call("POST", `/v1/admin/support/${id}`, { close: true, outcome: "not_upheld", resolution: "The seller had proof" })); expect(await see()).toMatchObject({ outcome: "not_upheld", resolution: "The seller had proof" });
  expect((await q(pool, "select action from audit_log where target = $1 or (action = 'tickets.viewed' and target = $2) order by created_at", [id, u.user.id])).map((r) => r.action)).toEqual(expect.arrayContaining(["ticket.taken", "ticket.note", "ticket.closed", "tickets.viewed"]));
});
test("patterns are counted and explained, a person decides, and nothing happens by itself", async () => {
  const s = await stall({ funds: 5000_00 }), b = await login(); for (let i = 0; i < 6; i++) { const { id } = await ok(order(s, b, 200_00)); await ok(confirm(s.owner, id, 200_00)); if (i < 4) await ok(s.owner.call("POST", `/v1/studio/place-orders/${id}/return`, { key: randomUUID() })); }
  await watchRisk(); await watchRisk(); const list = async (show = "open") => (await ok(boss.call("GET", `/v1/admin/risk?show=${show}`))).flags.filter((f: any) => f.userId === b.user.id || f.brandId === s.brand), flags = await list();
  expect(flags.map((f: any) => [f.rule, f.detail, f.times]).sort()).toEqual([["many_returns", "4 of 6 orders in 30 days were returned.", 1], ["quick_sales", "6 sales typed in for the same customer in 24 hours.", 1]]); expect((await ok(boss.call("GET", "/v1/admin/queue"))).risks).toBeGreaterThanOrEqual(2);
  expect((await b.call("GET", "/v1/wallet")).statusCode).toBe(200); expect((await ok(b.call("GET", "/v1/wallet"))).pendingPaise).toBe(40_00); // nothing was held or taken
  const f = flags.find((x: any) => x.rule === "many_returns"); expect((await boss.call("POST", `/v1/admin/risk/${f.id}`, { status: "cleared", note: "" })).statusCode).toBe(400); await ok(boss.call("POST", `/v1/admin/risk/${f.id}`, { status: "acted", note: "Asked them about it", tell: "You returned many orders. Please check before you buy." })); expect((await boss.call("POST", `/v1/admin/risk/${f.id}`, { status: "cleared", note: "Changed my mind" })).json().code).toBe("decided");
  await watchRisk(); expect((await list()).map((x: any) => x.rule)).toEqual(["quick_sales"]); expect((await list("decided"))[0]).toMatchObject({ rule: "many_returns", status: "acted", decidedBy: "admin@campus.example" });
  expect((await q(pool, "select data from events where type = 'flag.acted' and user_id = $1", [b.user.id]))[0]!.data.why).toContain("returned many orders");
});
