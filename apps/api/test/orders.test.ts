import { afterAll, beforeAll, expect, test } from "vitest";
import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app";
import { pool, q } from "../src/db";
import { balance, sharedBalance } from "../src/ledger";
import { migrate } from "../src/migrate";
import { askChatBuyers, settleOverdue } from "../src/missing";
import { expireOrders } from "../src/place-orders";
import { confirmDue } from "../src/rewards";

let app: FastifyInstance, boss: Me, n = 0;
beforeAll(async () => {
  if (!/test/.test(process.env.DATABASE_URL!)) throw new Error("refusing to wipe a database without 'test' in its name");
  await pool.query("drop schema public cascade; create schema public");
  await migrate(); app = await buildApp(); boss = await login("admin@campus.example");
});
afterAll(async () => { await app.close(); await pool.end(); });
type Me = Awaited<ReturnType<typeof login>>;
async function login(email = `p${++n}@mail.example`) {
  const remoteAddress = `10.2.${++n >> 8}.${n & 255}`, { devCode, challengeId } = (await app.inject({ method: "POST", url: "/v1/auth/code", payload: { email }, remoteAddress })).json();
  const { user, token } = (await app.inject({ method: "POST", url: "/v1/auth/verify", payload: { challengeId, code: devCode }, headers: { "x-client": "mobile" }, remoteAddress })).json();
  return { user, email, call: (method: any, url: string, payload?: any) => app.inject({ method, url, payload, remoteAddress, headers: { authorization: `Bearer ${token}` } }) };
}
async function sound() {
  expect((await q(pool, "select coalesce(sum(amount_paise),0)::bigint s from entries"))[0].s).toBe(0);
  expect(await q(pool, "select a.id from accounts a left join entries e on e.account_id = a.id where a.kind in ('user_pending','user_available','brand_funds') group by a.id having a.balance_paise <> coalesce(sum(e.amount_paise),0)")).toEqual([]);
}
const FUNDS = 1000_00;
/** An approved, funded stall with one place, made through the real routes. Only the connection test is skipped. 10% back and a 2% fee. */
async function stall(o: { holdDays?: number; funds?: number; site?: boolean } = {}) {
  const owner = await login(), name = `Stall ${++n}`, url = o.site ? "https://shop.example" : "https://wa.me/919811122233", brand = (await owner.call("POST", "/v1/studio/brand", { name, tagline: "A fine stall", category: "food", palette: 1, websiteUrl: url })).json().id as string;
  const offer = (await owner.call("POST", "/v1/studio/offers", { title: "Cashback on all", landingUrl: url, publicBps: 1000, memberBps: 1000, sharerBps: 500, orderCapPaise: 1000_00, holdDays: o.holdDays ?? 7, budgetPaise: 5000_00 })).json().id as string;
  await owner.call("POST", "/v1/studio/connect", o.site ? { method: "api" } : { method: "manual", settings: { channel: "whatsapp", handle: "9811122233" } });
  await pool.query("update connections set status = 'live', certified_at = now() where brand_id = $1", [brand]);
  await boss.call("POST", `/v1/admin/brands/${brand}/status`, { status: "approved" }); await boss.call("POST", `/v1/admin/offers/${offer}/status`, { status: "live" });
  await boss.call("POST", `/v1/admin/brands/${brand}/funds`, { amountPaise: o.funds ?? FUNDS, reference: `BANK ${++n}` });
  const p = await owner.call("POST", "/v1/studio/places", { name: "Main gate" }); expect(p.statusCode).toBe(200);
  return { owner, brand, offer, name, place: p.json().code as string, placeId: p.json().id as string };
}
type Stall = Awaited<ReturnType<typeof stall>>;
const order = (s: Stall, who: Me, amountPaise = 250_00, key: string = randomUUID(), ref?: string) => who.call("POST", `/v1/at/${s.place}/orders`, { offerId: s.offer, amountPaise, key, ref });
const placed = async (s: Stall, who: Me, amountPaise = 250_00) => { const r = await order(s, who, amountPaise); expect(r.statusCode, r.body).toBe(200); return r.json().id as string; };
const mine = async (who: Me, id: string) => (await who.call("GET", `/v1/place-orders/${id}`)).json();
const confirm = (who: Me, id: string, amountPaise = 250_00) => who.call("POST", `/v1/studio/place-orders/${id}/confirm`, { amountPaise });
const back = (who: Me, id: string, amountPaise?: number, key: string = randomUUID()) => who.call("POST", `/v1/studio/place-orders/${id}/return`, { key, amountPaise });
const say = (who: Me, id: string, what: string, body: object = {}) => who.call("POST", `/v1/place-orders/${id}/${what}`, body);
const waiting = (who: Me) => balance(pool, "user_pending", who.user.id), funds = (s: Stall) => balance(pool, "brand_funds", s.brand);
const older = (id: string, by: string) => pool.query("update orders set created_at = created_at - $2::interval, expires_at = expires_at - $2::interval where id = $1", [id, by]);
const log = async (id: string) => (await q(pool, "select what from order_events where order_id = $1 order by id", [id])).map((e) => e.what);
async function hire(s: Stall) { const w = await login(); await s.owner.call("POST", "/v1/studio/team", { email: w.email }); const [i] = (await w.call("GET", "/v1/studio")).json().invites; await w.call("POST", `/v1/studio/invites/${i.id}`, { accept: true }); return w; }

test("scan, bill, pay, confirm, unlock: the four facts move on their own and only the seller's yes moves money", async () => {
  const s = await stall(), b = await login(), page = (await app.inject({ method: "GET", url: `/v1/at/${s.place.toLowerCase()}` })).json();
  expect(page).toMatchObject({ place: "Main gate", brand: { name: s.name }, offers: [{ id: s.offer, publicBps: 1000 }], waitingId: null });
  const id = await placed(s, b); expect((await b.call("GET", `/v1/at/${s.place}`)).json().waitingId).toBe(id);
  expect(await mine(b, id)).toMatchObject({ status: "waiting", payment: "none", handover: "none", cashback: { status: "none", paise: 25_00 }, brandName: s.name });
  expect((await say(b, id, "paid", { method: "upi", paymentRef: "4012 8888 1111" })).statusCode).toBe(200);
  expect(await mine(b, id)).toMatchObject({ status: "waiting", payment: "claimed", paymentRef: "401288881111", cashback: { status: "none" } }); expect([await waiting(b), await funds(s)]).toEqual([0, FUNDS]);
  expect((await s.owner.call("GET", "/v1/studio")).json().waiting).toBe(1);
  const [seen] = (await s.owner.call("GET", "/v1/studio/place-orders")).json().orders; expect(seen).toMatchObject({ id, payment: "claimed", paymentRef: "401288881111", costPaise: 30_00, customer: null, similar: false }); expect(JSON.stringify(seen)).not.toContain(b.email);
  const fee = await sharedBalance(pool, "platform_pending"); expect((await confirm(s.owner, id)).json()).toEqual({ status: "accepted" });
  expect((await s.owner.call("GET", "/v1/studio")).json().waiting).toBe(0); expect((await s.owner.call("GET", "/v1/studio/orders")).json().orders[0]).toMatchObject({ placeOrderId: id, place: "Main gate" });
  expect(await mine(b, id)).toMatchObject({ status: "accepted", payment: "received", handover: "done", cashback: { status: "pending", paise: 25_00 } }); expect([await waiting(b), await funds(s), await sharedBalance(pool, "platform_pending") - fee]).toEqual([25_00, FUNDS - 30_00, 5_00]);
  expect((await b.call("GET", "/v1/wallet")).json().conversions[0]).toMatchObject({ brandName: s.name, amountPaise: 250_00, status: "pending" });
  await pool.query("update conversions set confirm_at = now() where brand_id = $1", [s.brand]); await confirmDue(); expect((await mine(b, id)).cashback.status).toBe("confirmed"); expect(await balance(pool, "user_available", b.user.id)).toBe(25_00);
  expect((await back(s.owner, id)).json().code).toBe("already_confirmed"); expect(await log(id)).toEqual(["placed", "paid", "confirmed"]); await sound();
});
test("repeats and people tapping together count once", async () => {
  const s = await stall(), b = await login(), w = await hire(s), key = randomUUID(), made = await Promise.all([1, 2, 3, 4].map(() => order(s, b, 250_00, key)));
  expect(new Set(made.map((r) => r.json().id)).size).toBe(1); const id = made[0]!.json().id; expect((await order(s, b, 300_00, key)).json().code).toBe("key_reused"); expect((await order(s, b)).json().code).toBe("waiting");
  const yes = await Promise.all([s.owner, w, s.owner, w, s.owner].map((x) => confirm(x, id))); expect(yes.every((r) => r.json().status === "accepted")).toBe(true);
  expect([await waiting(b), await funds(s)]).toEqual([25_00, FUNDS - 30_00]); expect((await log(id)).filter((x) => x === "confirmed")).toHaveLength(1); expect((await confirm(s.owner, id, 200_00)).json().code).toBe("order_mismatch");
  const k = randomUUID(); await Promise.all([1, 2, 3].map(() => back(w, id, 50_00, k))); expect([await waiting(b), await funds(s)]).toEqual([20_00, FUNDS - 24_00]);
  await Promise.all([1, 2, 3].map(() => back(s.owner, id))); expect([await waiting(b), await funds(s)]).toEqual([0, FUNDS]); expect(await log(id)).toEqual(["placed", "confirmed", "refunded", "returned"]); await sound();
});
test("two different bills at once from one person leave one waiting order, and cancel against confirm has one winner", async () => {
  const s = await stall(), b = await login(), both = await Promise.all([order(s, b, 100_00), order(s, b, 200_00)]); expect(both.map((r) => r.statusCode).sort()).toEqual([200, 409]);
  for (let i = 0; i < 6; i++) {
    const c = await login(), id = await placed(s, c, 100_00); const [x, y] = await Promise.all([say(c, id, "cancel"), confirm(s.owner, id, 100_00)]); expect([x!.statusCode, y!.statusCode].sort()).toEqual([200, 409]);
    expect(await waiting(c)).toBe(y!.statusCode === 200 ? 10_00 : 0); expect((await mine(c, id)).status).toBe(y!.statusCode === 200 ? "accepted" : "cancelled");
  }
  await sound();
});
test("a different amount counts only once the customer agrees to exactly that", async () => {
  const s = await stall(), b = await login(), id = await placed(s, b); expect((await confirm(s.owner, id, 200_00)).json()).toEqual({ status: "asked" }); expect(await waiting(b)).toBe(0);
  expect(await mine(b, id)).toMatchObject({ status: "waiting", offeredPaise: 200_00, amountPaise: 250_00, can: { agree: true } });
  await confirm(s.owner, id, 210_00); expect((await say(b, id, "agree", { amountPaise: 200_00 })).json().code).toBe("amount_changed"); await Promise.all([1, 2, 3].map(() => say(b, id, "agree", { amountPaise: 210_00 })));
  expect(await waiting(b)).toBe(21_00); expect(await mine(b, id)).toMatchObject({ status: "accepted", amountPaise: 210_00, offeredPaise: null }); expect(await log(id)).toEqual(["placed", "amount", "amount", "agreed"]);
  // The customer doesn't agree: the seller has had their say, so it goes straight to our team.
  const c = await login(), j = await placed(s, c); await confirm(s.owner, j, 50_00); expect((await say(c, j, "report")).statusCode).toBe(200); expect(await mine(c, j)).toMatchObject({ payment: "checking", report: "escalated" }); expect((await say(c, j, "agree", { amountPaise: 50_00 })).json().code).toBe("reported");
  const [m] = await q(pool, "select id from missing_orders where user_id = $1", [c.user.id]); await boss.call("POST", `/v1/admin/missing/${m.id}`, { approve: true, code: "payment_seen" });
  expect(await waiting(c)).toBe(25_00); expect(await mine(c, j)).toMatchObject({ status: "accepted", payment: "received", amountPaise: 250_00 }); await sound();
});
test("silence never pays by itself: our team decides, and it counts against the seller", async () => {
  const s = await stall(), b = await login(), id = await placed(s, b); expect((await say(b, id, "report")).json().code).toBe("too_soon"); await older(id, "11 minutes");
  // Whatever amount is sent, the report is about the bill.
  const [k] = await q(pool, "select click_id from orders where id = $1", [id]); expect((await b.call("POST", "/v1/missing", { clickId: k.click_id, amountPaise: 90000_00 })).statusCode).toBe(200); expect((await q(pool, "select amount_paise from missing_orders where click_id = $1", [k.click_id]))[0].amount_paise).toBe(250_00);
  expect((await say(b, id, "cancel")).json().code).toBe("reported"); expect((await s.owner.call("POST", `/v1/studio/place-orders/${id}/decline`, { reason: "Never saw them" })).json().code).toBe("reported");
  await pool.query("update missing_orders set decide_by = now() where click_id = $1", [k.click_id]); await settleOverdue(); expect(await waiting(b)).toBe(0); expect((await mine(b, id)).report).toBe("escalated"); expect((await boss.call("GET", `/v1/admin/brands/${s.brand}/record`)).json().silent).toBe(1);
  const [m] = (await boss.call("GET", "/v1/admin/queue")).json().missing.filter((x: any) => x.brandName === s.name); await boss.call("POST", `/v1/admin/missing/${m.id}`, { approve: false, code: "no_payment", reason: "No payment was found." });
  expect(await mine(b, id)).toMatchObject({ status: "declined", reason: "No payment was found.", can: { report: false } }); expect((await confirm(s.owner, id)).json().code).toBe("checked"); expect(await funds(s)).toBe(FUNDS);
});
test("a seller can answer a report with a yes, or refuse it and be checked", async () => {
  const s = await stall(), b = await login(), id = await placed(s, b); await older(id, "11 minutes"); await say(b, id, "report"); const [m] = (await s.owner.call("GET", "/v1/studio/orders")).json().missing; expect(m.atStall).toBe(true);
  expect((await s.owner.call("POST", `/v1/studio/missing/${m.id}`, { approve: true })).statusCode).toBe(200); expect(await mine(b, id)).toMatchObject({ status: "accepted", report: "approved" }); expect((await confirm(s.owner, id)).json().status).toBe("accepted"); expect([await waiting(b), await funds(s)]).toEqual([25_00, FUNDS - 30_00]);
  const c = await login(), j = await placed(s, c); await older(j, "11 minutes"); await say(c, j, "report"); const [x] = (await s.owner.call("GET", "/v1/studio/orders")).json().missing; await s.owner.call("POST", `/v1/studio/missing/${x.id}`, { approve: false, reason: "They didn’t pay me." });
  expect(await mine(c, j)).toMatchObject({ status: "declined", can: { report: true } }); expect((await say(c, j, "report")).statusCode).toBe(200); expect((await mine(c, j)).report).toBe("escalated");
  const d = await login(), e = await placed(s, d); await s.owner.call("POST", `/v1/studio/place-orders/${e}/decline`, { reason: "Not my customer" }); expect(await mine(d, e)).toMatchObject({ status: "declined", reason: "Not my customer" }); await say(d, e, "report"); expect((await mine(d, e)).report).toBe("escalated"); await sound();
});
test("a confirmed sale can be disputed, and the order follows the decision", async () => {
  const s = await stall(), b = await login(), id = await placed(s, b); await confirm(s.owner, id); await back(s.owner, id); expect(await mine(b, id)).toMatchObject({ payment: "returned", handover: "returned", cashback: { status: "reversed" } }); expect((await confirm(s.owner, id)).json().code).toBe("returned");
  const [v] = (await b.call("GET", "/v1/wallet")).json().conversions; expect((await b.call("POST", `/v1/orders/${v.id}/dispute`, { note: "I still have it" })).statusCode).toBe(200); const [m] = await q(pool, "select id from missing_orders where user_id = $1", [b.user.id]); await boss.call("POST", `/v1/admin/missing/${m.id}`, { approve: true, code: "payment_seen" });
  expect(await mine(b, id)).toMatchObject({ status: "accepted", payment: "received", handover: "done", cashback: { status: "pending" } }); expect([await waiting(b), await funds(s)]).toEqual([25_00, FUNDS - 30_00]); expect((await back(s.owner, id)).json().code).toBe("checked"); expect((await back(s.owner, id, 10_00)).json().code).toBe("checked"); await sound();
});
test("an order waits two hours, and a late yes works for seven days", async () => {
  const s = await stall(), b = await login(), id = await placed(s, b); await older(id, "3 hours"); expect((await mine(b, id)).status).toBe("expired"); const again = await placed(s, b, 100_00); expect(again).not.toBe(id);
  await older(again, "3 hours"); await expireOrders(); expect((await q(pool, "select status from orders where id = $1", [again]))[0].status).toBe("expired"); expect((await confirm(s.owner, again, 100_00)).json().status).toBe("accepted"); await older(id, "7 days"); expect((await confirm(s.owner, id)).json().code).toBe("too_late"); expect(await waiting(b)).toBe(10_00);
});
test("in-person cashback waits at least a day, and keeps the terms it was made with", async () => {
  const s = await stall({ holdDays: 0 }), b = await login(), id = await placed(s, b); await pool.query("update offers set public_bps = 100, member_bps = 100 where id = $1", [s.offer]); await confirm(s.owner, id); expect(await waiting(b)).toBe(25_00);
  const [v] = await q(pool, "select confirm_at > now() + interval '23 hours' ok from conversions where brand_id = $1", [s.brand]); expect(v.ok).toBe(true); await confirmDue(); expect(await balance(pool, "user_available", b.user.id)).toBe(0);
});
test("a payment reference backs one order per startup, and a UPI ID is refused", async () => {
  const s = await stall(), t = await stall(), [a, b] = [await login(), await login()], x = await placed(s, a), y = await placed(s, b), z = await placed(t, b); const pay = (w: Me, id: string, paymentRef: string) => say(w, id, "paid", { method: "upi", paymentRef });
  expect((await pay(a, x, "me@upi")).statusCode).toBe(400); await pay(a, x, "AB12345678"); expect((await pay(b, y, "ab 1234 5678")).json().code).toBe("ref_used"); expect((await pay(b, z, "AB12345678")).statusCode).toBe(200);
  await s.owner.call("POST", `/v1/studio/place-orders/${x}/decline`, { reason: "Not paid" }); expect((await pay(b, y, "AB12345678")).statusCode).toBe(200); expect((await confirm(s.owner, x)).json().code).toBe("ref_used"); expect((await confirm(s.owner, y)).json().status).toBe("accepted"); await sound();
});
test("nobody sells to themselves, and nobody touches someone else's order", async () => {
  const s = await stall(), t = await stall(), w = await hire(s), b = await login(), id = await placed(s, b); for (const x of [s.owner, w]) expect((await order(s, x)).json().code).toBe("own_brand");
  for (const x of [t.owner, await hire(t)]) { expect((await confirm(x, id)).statusCode).toBe(404); expect((await back(x, id)).statusCode).toBe(404); expect((await x.call("POST", `/v1/studio/place-orders/${id}/decline`, { reason: "Not mine" })).statusCode).toBe(404); expect((await x.call("GET", "/v1/studio/place-orders")).json().orders).toEqual([]); }
  const o = await login(); expect((await o.call("GET", `/v1/place-orders/${id}`)).statusCode).toBe(404); for (const what of ["cancel", "report"]) expect((await say(o, id, what)).statusCode).toBe(404); expect((await confirm(b, id)).statusCode).toBe(404); expect((await app.inject({ method: "POST", url: `/v1/at/${s.place}/orders`, payload: {} })).statusCode).toBe(401);
  const late = await login(), j = await placed(s, late); await s.owner.call("POST", "/v1/studio/team", { email: late.email }); const [i] = (await late.call("GET", "/v1/studio")).json().invites; await late.call("POST", `/v1/studio/invites/${i.id}`, { accept: true }); expect((await confirm(late, j)).json().code).toBe("own_code");
  expect((await w.call("GET", "/v1/studio/place-orders")).json().orders[0]).toMatchObject({ costPaise: null, by: null }); await confirm(w, id); expect((await s.owner.call("GET", "/v1/studio/place-orders")).json().orders.find((x: any) => x.id === id).by).toBe(w.email); expect(await waiting(b)).toBe(25_00);
});
test("sharing still pays the friend, and a second similar sale is pointed out", async () => {
  const s = await stall(), b = await login(), f = await login(), id = (await order(s, b, 200_00, randomUUID(), f.user.refCode)).json().id; await confirm(s.owner, id, 200_00); expect([await waiting(b), await waiting(f)]).toEqual([20_00, 10_00]);
  await placed(s, b, 210_00); expect((await s.owner.call("GET", "/v1/studio/place-orders")).json().orders[0]).toMatchObject({ similar: true, customer: 1 }); await sound();
});
test("the printed page never promises cashback that isn't there", async () => {
  const s = await stall(), b = await login(), page = async () => b.call("GET", `/v1/at/${s.place}`); await s.owner.call("POST", `/v1/studio/offers/${s.offer}/status`, { status: "paused" }); expect((await page()).json().offers).toEqual([]); expect((await order(s, b)).statusCode).toBe(404); await s.owner.call("POST", `/v1/studio/offers/${s.offer}/status`, { status: "live" });
  await s.owner.call("POST", `/v1/studio/places/${s.placeId}`, { active: false }); expect((await page()).statusCode).toBe(404); expect((await order(s, b)).statusCode).toBe(404); await s.owner.call("POST", `/v1/studio/places/${s.placeId}`, { active: true, name: "Hostel 4" }); expect((await page()).json().place).toBe("Hostel 4");
  const poor = await stall({ funds: 20_00 }), id = await placed(poor, b); await confirm(poor.owner, id); /* ₹20 covers cashback on ₹110 of any order, and that is all the customer was shown */ expect(await funds(poor)).toBe(6_80); expect((await b.call("GET", `/v1/at/${poor.place}`)).json().offers).toEqual([]); await pool.query("update conversions set confirm_at = now() where brand_id = $1", [poor.brand]); await confirmDue(); expect(await balance(pool, "user_available", b.user.id)).toBe(11_00);
  await boss.call("POST", `/v1/admin/brands/${s.brand}/status`, { status: "suspended", reason: "Under review" }); expect((await page()).statusCode).toBe(404); await sound();
});
test("places: ten at most, one name each, owners only", async () => {
  const s = await stall(), t = await stall(), w = await hire(s); expect((await w.call("POST", "/v1/studio/places", { name: "Mine" })).json().code).toBe("owner_only"); expect((await s.owner.call("POST", "/v1/studio/places", { name: "MAIN GATE" })).json().code).toBe("exists"); expect((await t.owner.call("POST", `/v1/studio/places/${s.placeId}`, { active: false })).statusCode).toBe(404);
  const r = await Promise.all(Array.from({ length: 12 }, (_, i) => s.owner.call("POST", "/v1/studio/places", { name: `Gate ${i}` }))); expect(r.filter((x) => x.statusCode === 200)).toHaveLength(9); const all = (await s.owner.call("GET", "/v1/studio/places")).json().places; expect(all).toHaveLength(10); expect(new Set(all.map((p: any) => p.code)).size).toBe(10);
});
test("a startup with a website can sell at a stall, and its broken website still shows as broken", async () => {
  const s = await stall({ site: true }), b = await login(); const id = await placed(s, b); await confirm(s.owner, id); expect(await waiting(b)).toBe(25_00); expect((await q(pool, "select last_order_at from connections where brand_id = $1", [s.brand]))[0].last_order_at).toBeNull();
  const [v] = (await s.owner.call("GET", "/v1/studio/orders")).json().orders; expect((await s.owner.call("POST", `/v1/studio/orders/${v.id}/cancel`, {})).statusCode).toBe(200); expect((await mine(b, id)).payment).toBe("returned"); expect(await funds(s)).toBe(FUNDS);
});
test("typing the code into New sale can't pay a second time, and nobody is asked about it the next day", async () => {
  const s = await stall(), b = await login(), id = await placed(s, b), { code } = await mine(b, id); expect((await s.owner.call("POST", "/v1/studio/orders", { code, amountPaise: 250_00 })).json().code).toBe("in_list"); expect((await b.call("GET", "/v1/visits")).json().visits).toEqual([]);
  await pool.query("update clicks set created_at = now() - interval '1 day' where code = $1", [code]); await askChatBuyers(); expect(await q(pool, "select 1 from events where user_id = $1 and type = 'chat.ask'", [b.user.id])).toEqual([]);
});
test("leaving takes personal details with it, and the history can't be edited", async () => {
  const s = await stall(), b = await login(), id = await placed(s, b); await say(b, id, "paid", { method: "upi", paymentRef: "ZZ99887766" }); expect((await b.call("GET", "/v1/account/export")).json().in_person_orders).toHaveLength(1); expect((await b.call("POST", "/v1/account/delete", { lose: 0 })).statusCode).toBe(200);
  expect((await q(pool, "select status, payment_ref from orders where id = $1", [id]))[0]).toEqual({ status: "cancelled", payment_ref: null }); expect((await confirm(s.owner, id)).json().code).toBe("cancelled");
  await expect(pool.query("delete from order_events")).rejects.toThrow("append-only"); await expect(pool.query("update order_events set what = 'paid'")).rejects.toThrow("append-only");
});
