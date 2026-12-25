import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app";
import { signBody } from "../src/crypto";
import { pool, q } from "../src/db";
import { balance } from "../src/ledger";
import { migrate } from "../src/migrate";
import { announceDrops, releaseExpiredClaims } from "../src/drops";
import { deliverEmail, deliverInApp } from "../src/events";
import { confirmDue, recordOrder } from "../src/rewards";

let app: FastifyInstance;
beforeAll(async () => {
  if (!/test/.test(process.env.DATABASE_URL!)) throw new Error("refusing to wipe a database without 'test' in its name");
  await pool.query("drop schema public cascade; create schema public");
  await migrate();
  app = await buildApp();
  admin = await login("campus.example", "admin");
});
afterAll(async () => { await app.close(); await pool.end(); });

let n = 0, ip = 0;
async function login(domain = "mail.example", local = `u${++n}`) {
  const email = `${local}@${domain}`, remoteAddress = `10.0.${++ip >> 8}.${ip & 255}`;
  const { devCode } = (await app.inject({ method: "POST", url: "/v1/auth/code", payload: { email }, remoteAddress })).json();
  const { user, token } = (await app.inject({ method: "POST", url: "/v1/auth/verify", payload: { email, code: devCode }, headers: { "x-client": "mobile" }, remoteAddress })).json();
  const call = async (method: any, url: string, payload?: any, headers = {}) => app.inject({ method, url, payload, remoteAddress, headers: { authorization: `Bearer ${token}`, ...headers } });
  return { user, call };
}
type Me = Awaited<ReturnType<typeof login>>;
let admin: Me, founder: Me, brandId: string, secret: string, offerId: string;

beforeEach(async () => {
  founder = await login("campus.example");
  brandId = (await founder.call("POST", "/v1/studio/brand", { name: `Brand ${n}`, tagline: "A fine thing", category: "food", palette: 1, websiteUrl: "https://b.example" })).json().id;
  offerId = (await founder.call("POST", "/v1/studio/offers", { title: "Cashback on all", landingUrl: "https://b.example/shop?x=1", publicBps: 1000, memberBps: 2000, sharerBps: 500, orderCapPaise: 1000_00, holdDays: 7, budgetPaise: 5000_00 })).json().id;
  secret = (await founder.call("POST", "/v1/studio/secret", {})).json().secret;
  await admin.call("POST", `/v1/admin/brands/${brandId}/status`, { status: "approved" });
  await admin.call("POST", `/v1/admin/offers/${offerId}/status`, { status: "live" });
  await admin.call("POST", `/v1/admin/brands/${brandId}/funds`, { amountPaise: 1000_00, reference: `UTR-${brandId}` });
});
const click = async (who: Me, ref?: string) => new URL((await who.call("POST", "/v1/clicks", { offerId, ref })).json().url).searchParams.get("pehla_click")!;
function brandCall(url: string, body: object, over: Record<string, string> = {}) {
  const payload = JSON.stringify(body), ts = String(Math.floor(Date.now() / 1000));
  return app.inject({ method: "POST", url, payload, headers: { "content-type": "application/json", "x-pehla-brand": brandId, "x-pehla-timestamp": ts, "x-pehla-signature": signBody(secret, ts, payload), ...over } });
}
const mature = () => pool.query("update conversions set confirm_at = now() - interval '1 minute' where brand_id = $1", [brandId]);
const drain = async () => { while (await confirmDue()); };
async function ledgerIsSound() {
  expect((await q(pool, "select coalesce(sum(amount_paise),0)::bigint s from entries"))[0].s).toBe(0);
  expect(await q(pool, `select a.id from accounts a left join entries e on e.account_id = a.id where a.kind in ('user_pending','user_available','brand_funds') group by a.id having a.balance_paise <> coalesce(sum(e.amount_paise),0)`)).toEqual([]);
}

test("full journey: click, order, release, withdraw, paid", async () => {
  const me = await login("campus.example");
  const c = await click(me);
  expect((await brandCall("/v1/orders", { clickId: c, orderId: "A1", amountPaise: 600_00 })).statusCode).toBe(201);
  expect(await balance(pool, "user_pending", me.user.id)).toBe(120_00);
  expect(await balance(pool, "brand_funds", brandId)).toBe(1000_00 - 120_00 - 12_00);
  await drain();
  expect(await balance(pool, "user_available", me.user.id)).toBe(0); // still inside the return window
  await mature(); await drain();
  expect(await balance(pool, "user_available", me.user.id)).toBe(120_00);
  const pay = () => me.call("POST", "/v1/payouts", { amountPaise: 110_00, upi: "me@bank" }, { "idempotency-key": "same-key-1" });
  const [a, b] = await Promise.all([pay(), pay()]);
  expect(a.json().id).toBe(b.json().id);
  expect(await balance(pool, "user_available", me.user.id)).toBe(10_00);
  expect((await admin.call("POST", `/v1/admin/payouts/${a.json().id}/settle`, { status: "paid", reference: "UTR9" })).statusCode).toBe(200);
  expect((await admin.call("POST", `/v1/admin/payouts/${a.json().id}/settle`, { status: "failed", reference: "UTR9" })).statusCode).toBe(409);
  await ledgerIsSound();
});
test("a failed payout returns the money", async () => {
  const me = await login("campus.example");
  await brandCall("/v1/orders", { clickId: await click(me), orderId: "F1", amountPaise: 1000_00 });
  await mature(); await drain();
  const p = (await me.call("POST", "/v1/payouts", { amountPaise: 200_00, upi: "me@bank" }, { "idempotency-key": "failing-1" })).json();
  await admin.call("POST", `/v1/admin/payouts/${p.id}/settle`, { status: "failed", reference: "BANK-NO" });
  expect(await balance(pool, "user_available", me.user.id)).toBe(200_00);
  await ledgerIsSound();
});
test("twenty copies of one order pay once", async () => {
  const me = await login(), c = await click(me);
  const rs = await Promise.all(Array.from({ length: 20 }, () => brandCall("/v1/orders", { clickId: c, orderId: "D1", amountPaise: 500_00 })));
  expect(rs.filter((r) => r.statusCode === 201)).toHaveLength(1);
  expect(rs.filter((r) => r.statusCode === 200)).toHaveLength(19);
  expect(await balance(pool, "user_pending", me.user.id)).toBe(50_00);
  expect((await brandCall("/v1/orders", { clickId: c, orderId: "D1", amountPaise: 900_00 })).statusCode).toBe(409);
  await ledgerIsSound();
});
test("parallel withdrawals can't overspend", async () => {
  const me = await login("campus.example");
  await brandCall("/v1/orders", { clickId: await click(me), orderId: "O1", amountPaise: 1000_00 });
  await mature(); await drain();
  const rs = await Promise.all(Array.from({ length: 8 }, (_, i) => me.call("POST", "/v1/payouts", { amountPaise: 150_00, upi: "me@bank" }, { "idempotency-key": `parallel-${i}` })));
  expect(rs.filter((r) => r.statusCode === 200)).toHaveLength(1);
  expect(await balance(pool, "user_available", me.user.id)).toBe(50_00);
  await ledgerIsSound();
});
test("sharing pays the sharer, never yourself or the founder", async () => {
  const friend = await login(), me = await login();
  await brandCall("/v1/orders", { clickId: await click(me, friend.user.refCode), orderId: "S1", amountPaise: 1000_00 });
  expect(await balance(pool, "user_pending", friend.user.id)).toBe(50_00);
  expect(await balance(pool, "user_pending", me.user.id)).toBe(100_00);
  const w = (await friend.call("GET", "/v1/wallet")).json();
  expect(w.conversions[0]).toMatchObject({ role: "sharer", rewardPaise: 50_00, amountPaise: 0 });
  await brandCall("/v1/orders", { clickId: await click(me, me.user.refCode), orderId: "S2", amountPaise: 100_00 });
  expect(await balance(pool, "user_pending", me.user.id)).toBe(110_00);
  await brandCall("/v1/orders", { clickId: await click(founder), orderId: "S3", amountPaise: 100_00 });
  expect(await balance(pool, "user_pending", founder.user.id)).toBe(0);
});
test("cashback is capped and returns undo it exactly", async () => {
  const me = await login();
  await brandCall("/v1/orders", { clickId: await click(me), orderId: "R1", amountPaise: 9999_00 });
  expect(await balance(pool, "user_pending", me.user.id)).toBe(100_00);
  await Promise.all([brandCall("/v1/orders/reverse", { orderId: "R1" }), brandCall("/v1/orders/reverse", { orderId: "R1" })]);
  expect(await balance(pool, "user_pending", me.user.id)).toBe(0);
  expect(await balance(pool, "brand_funds", brandId)).toBe(1000_00);
  await brandCall("/v1/orders", { clickId: await click(me), orderId: "R2", amountPaise: 100_00 });
  await mature(); await drain();
  expect((await brandCall("/v1/orders/reverse", { orderId: "R2" })).statusCode).toBe(409);
  await ledgerIsSound();
});
test("a brand in debt stops earning clicks and its cashback waits for a top-up", async () => {
  const me = await login("campus.example"), clicks = await Promise.all(Array.from({ length: 5 }, () => click(me)));
  for (const [i, c] of clicks.entries()) await brandCall("/v1/orders", { clickId: c, orderId: `B${i}`, amountPaise: 1000_00 });
  expect(await balance(pool, "brand_funds", brandId)).toBe(-100_00);
  expect((await me.call("POST", "/v1/clicks", { offerId })).statusCode).toBe(404);
  await mature(); await drain();
  expect(await balance(pool, "user_available", me.user.id)).toBe(0);
  await admin.call("POST", `/v1/admin/brands/${brandId}/funds`, { amountPaise: 500_00, reference: `UTR2-${brandId}` });
  await drain();
  expect(await balance(pool, "user_available", me.user.id)).toBe(1000_00);
  await ledgerIsSound();
});
test("concurrent orders and releases don't deadlock", async () => {
  const people = await Promise.all(Array.from({ length: 6 }, () => login()));
  await admin.call("POST", `/v1/admin/brands/${brandId}/funds`, { amountPaise: 1_00_000_00, reference: `UTR3-${brandId}` });
  const cs = await Promise.all(Array.from({ length: 60 }, (_, i) => click(people[i % 6]!, people[(i + 1 + (i % 4)) % 6]!.user.refCode)));
  await Promise.all(cs.slice(0, 30).map((c, i) => recordOrder(brandId, { clickId: c, orderId: `C${i}`, amountPaise: 100_00 + i })));
  await mature();
  await Promise.all([confirmDue(7), confirmDue(7), confirmDue(7), confirmDue(7), ...cs.slice(30).map((c, i) => recordOrder(brandId, { clickId: c, orderId: `E${i}`, amountPaise: 100_00 }))]);
  await drain();
  await ledgerIsSound();
});
test("the order API rejects forged, stale and cross-brand calls", async () => {
  const me = await login(), body = { clickId: await click(me), orderId: "X1", amountPaise: 100_00 };
  expect((await brandCall("/v1/orders", body, { "x-pehla-signature": "0".repeat(64) })).statusCode).toBe(401);
  expect((await brandCall("/v1/orders", body, { "x-pehla-timestamp": "1000" })).statusCode).toBe(401);
  expect((await brandCall("/v1/orders", { ...body, amountPaise: -5 })).statusCode).toBe(400);
  await expect(recordOrder(founder.user.id, body)).rejects.toThrow("Unknown click");
});
test("people only reach what is theirs", async () => {
  const me = await login();
  expect((await me.call("GET", "/v1/admin/queue")).statusCode).toBe(403);
  expect((await app.inject("/v1/wallet")).statusCode).toBe(401);
  const other = await login();
  await other.call("POST", "/v1/studio/brand", { name: "Other", tagline: "Another thing", category: "tech", palette: 1, websiteUrl: "https://o.example" });
  expect((await other.call("POST", `/v1/studio/offers/${offerId}/status`, { status: "paused" })).statusCode).toBe(409);
  const mine = (await founder.call("POST", "/v1/studio/offers", { title: "Sneaky offer", landingUrl: "https://b.example", publicBps: 1000, memberBps: 1000, sharerBps: 0, orderCapPaise: 1000_00, holdDays: 7, budgetPaise: 5000_00 })).json().id;
  expect((await founder.call("POST", `/v1/studio/offers/${mine}/status`, { status: "live" })).statusCode).toBe(409);
});
test("the studio counts today's clicks, orders and sales", async () => {
  const me = await login(), c = await click(me); await click(me);
  await brandCall("/v1/orders", { clickId: c, orderId: "T1", amountPaise: 300_00 });
  const s = (await founder.call("GET", "/v1/studio")).json();
  expect(s.daily).toHaveLength(30);
  expect(s.daily.at(-1)).toMatchObject({ clicks: 2, orders: 1, salesPaise: 300_00 });
  expect(s.offers[0]).toMatchObject({ clicks: 2, orders: 1, spentPaise: 36_00 });
});
async function makeDrop(slots: number, bps = 4000, startsIn = 0) {
  const at = (m: number) => new Date(Date.now() + m * 60_000).toISOString();
  const r = await founder.call("POST", "/v1/studio/drops", { offerId, bps, slots, startsAt: at(startsIn), endsAt: at(startsIn + 60) });
  expect(r.statusCode).toBe(200);
  await admin.call("POST", `/v1/admin/drops/${r.json().id}/status`, { status: "approved" });
  if (!startsIn) await pool.query("update drops set starts_at = now() - interval '1 second' where id = $1", [r.json().id]);
  return r.json().id as string;
}
const claim = (who: Me, id: string) => who.call("POST", `/v1/drops/${id}/claim`, {});
const clickOf = (r: any) => new URL(r.json().url).searchParams.get("pehla_click")!;
const taken = async (id: string) => (await q(pool, "select taken from drops where id = $1", [id]))[0].taken;

test("a rush of 60 people for 10 places fills exactly 10", async () => {
  const id = await makeDrop(10), people = await Promise.all(Array.from({ length: 60 }, () => login()));
  const rs = await Promise.all(people.flatMap((p) => [claim(p, id), claim(p, id)])); // everyone double-taps
  const ok = people.filter((_, i) => rs[i * 2]!.statusCode === 200 || rs[i * 2 + 1]!.statusCode === 200);
  expect(ok).toHaveLength(10);
  expect(rs.every((r) => r.statusCode === 200 || r.json().code === "sold_out")).toBe(true);
  expect(await taken(id)).toBe(10);
});
test("a drop place pays the drop rate once, then the normal rate", async () => {
  const id = await makeDrop(5), me = await login(), c = clickOf(await claim(me, id));
  const mine = async () => (await me.call("GET", "/v1/my-drops")).json().claims;
  expect(await mine()).toMatchObject([{ dropId: id, status: "held" }]);
  expect((await app.inject("/v1/my-drops")).json()).toEqual({ reminders: [], claims: [] });
  const rs = await Promise.all(Array.from({ length: 8 }, () => brandCall("/v1/orders", { clickId: c, orderId: "DR1", amountPaise: 100_00 })));
  expect(rs.filter((r) => r.statusCode === 201)).toHaveLength(1);
  expect(await balance(pool, "user_pending", me.user.id)).toBe(40_00);
  await brandCall("/v1/orders", { clickId: c, orderId: "DR2", amountPaise: 100_00 });
  expect(await balance(pool, "user_pending", me.user.id)).toBe(50_00);
  expect((await claim(me, id)).json().code).toBe("already_used");
  expect(await mine()).toMatchObject([{ dropId: id, status: "ordered" }]);
  expect(await taken(id)).toBe(1);
  await ledgerIsSound();
});
test("unused places reopen, and a late order gets the drop rate only if one is free", async () => {
  const id = await makeDrop(5), people = await Promise.all(Array.from({ length: 6 }, () => login()));
  const clicks = await Promise.all(people.slice(0, 5).map(async (p) => clickOf(await claim(p, id))));
  expect((await claim(people[5]!, id)).json().code).toBe("sold_out");
  await pool.query("update claims set expires_at = now() - interval '5 minutes' where drop_id = $1", [id]);
  while (await releaseExpiredClaims());
  expect(await taken(id)).toBe(5); // still inside the grace period
  await pool.query("update claims set expires_at = now() - interval '20 minutes' where drop_id = $1", [id]);
  while (await releaseExpiredClaims());
  expect(await taken(id)).toBe(0);
  await brandCall("/v1/orders", { clickId: clicks[0], orderId: "L1", amountPaise: 100_00 });
  expect(await balance(pool, "user_pending", people[0]!.user.id)).toBe(40_00);
  await pool.query("update drops set taken = slots where id = $1", [id]);
  await brandCall("/v1/orders", { clickId: clicks[1], orderId: "L2", amountPaise: 100_00 });
  expect(await balance(pool, "user_pending", people[1]!.user.id)).toBe(10_00);
});
test("claims, orders and releases at the same moment stay consistent", async () => {
  await admin.call("POST", `/v1/admin/brands/${brandId}/funds`, { amountPaise: 50_000_00, reference: `UTR5-${brandId}` });
  const id = await makeDrop(20), people = await Promise.all(Array.from({ length: 40 }, () => login()));
  const first = await Promise.all(people.slice(0, 20).map((p) => claim(p, id)));
  await pool.query("update claims set expires_at = now() - interval '20 minutes' where drop_id = $1", [id]);
  const rs = await Promise.all([...first.map((r, i) => brandCall("/v1/orders", { clickId: clickOf(r), orderId: `M${i}`, amountPaise: 100_00 })), ...people.slice(20).map((p) => claim(p, id)), releaseExpiredClaims(), releaseExpiredClaims()]);
  expect(rs.filter((r) => typeof r !== "number" && r.statusCode >= 500)).toEqual([]);
  expect(await taken(id)).toBe((await q(pool, "select count(*) n from claims where drop_id = $1 and status <> 'released'", [id]))[0].n);
  await ledgerIsSound();
});
test("drops need approval, a better rate, a start time and someone other than the founder", async () => {
  const at = (m: number) => new Date(Date.now() + m * 60_000).toISOString();
  const make = (o: object) => founder.call("POST", "/v1/studio/drops", { offerId, bps: 4000, slots: 10, startsAt: at(60), endsAt: at(120), ...o });
  expect((await make({ bps: 2000 })).statusCode).toBe(400);
  expect((await make({ bps: 7000, slots: 2 })).statusCode).toBe(400);
  const { id } = (await make({})).json(), me = await login();
  expect((await make({ startsAt: at(90), endsAt: at(180) })).json().code).toBe("overlap");
  expect((await claim(me, id)).statusCode).toBe(404);
  await admin.call("POST", `/v1/admin/drops/${id}/status`, { status: "approved" });
  expect((await claim(me, id)).json().code).toBe("not_started");
  await pool.query("update drops set starts_at = now() where id = $1", [id]);
  expect((await claim(founder, id)).json().code).toBe("own_brand");
  expect((await app.inject({ method: "POST", url: `/v1/drops/${id}/claim`, payload: {} })).statusCode).toBe(401);
});
test("each event becomes one notification, however many workers run", async () => {
  const me = await login("campus.example");
  await brandCall("/v1/orders", { clickId: await click(me), orderId: "N1", amountPaise: 1000_00 });
  await mature(); await drain();
  await Promise.all([deliverInApp(3), deliverInApp(3), deliverInApp(), deliverInApp()]); while (await deliverInApp());
  const n = (await me.call("GET", "/v1/notifications")).json();
  expect(n.items.map((i: any) => i.title).sort()).toEqual(["₹200 is on its way", "₹200 unlocked"]);
  expect(n.unread).toBe(2);
  await me.call("POST", "/v1/notifications/read", {});
  expect((await me.call("GET", "/v1/notifications")).json().unread).toBe(0);
  expect((await founder.call("GET", "/v1/notifications")).json().items[0].title).toBe("Your first order from Pehla");
});
test("a rolled-back order leaves no event behind", async () => {
  const me = await login(), c = await click(me), before = (await q(pool, "select count(*) n from events"))[0].n;
  await brandCall("/v1/orders", { clickId: c, orderId: "RB", amountPaise: 100_00 });
  const after = (await q(pool, "select count(*) n from events"))[0].n;
  expect(after).toBeGreaterThan(before);
  await brandCall("/v1/orders", { clickId: c, orderId: "RB", amountPaise: 999_00 });
  await brandCall("/v1/orders", { clickId: c, orderId: "RB", amountPaise: 100_00 });
  expect((await q(pool, "select count(*) n from events"))[0].n).toBe(after);
});
test("reminders email once, retry on failure, and stop after eight tries", async () => {
  await pool.query("update deliveries set status = 'done' where consumer = 'email'");
  const id = await makeDrop(5, 4000, 30), me = await login();
  for (let i = 0; i < 2; i++) expect((await me.call("POST", `/v1/drops/${id}/remind`, { on: true })).statusCode).toBe(200);
  await announceDrops();
  expect(await deliverEmail(async () => {})).toBe(0); // too early
  await pool.query("update drops set starts_at = now() + interval '9 minutes' where id = $1", [id]);
  await Promise.all([announceDrops(), announceDrops()]);
  const due = () => pool.query("update deliveries set next_at = now() where consumer = 'email' and status = 'waiting'");
  expect(await deliverEmail(async () => { throw new Error("mail server down"); })).toBe(1);
  const sent: string[] = [];
  await due(); await Promise.all([deliverEmail(async (to) => { sent.push(to); }), deliverEmail(async (to) => { sent.push(to); })]);
  expect(sent).toEqual([me.user.email]);
  await pool.query("update deliveries set status = 'waiting', attempts = 7, next_at = now() where consumer = 'email' and event_id = (select max(id) from events)");
  await deliverEmail(async () => { throw new Error("still down"); });
  expect((await admin.call("GET", "/v1/admin/queue")).json().deadDeliveries).toBe(1);
});
test("two hundred students behind one campus address can all shop", async () => {
  const people = await Promise.all(Array.from({ length: 4 }, () => login()));
  const rs = await Promise.all(Array.from({ length: 200 }, (_, i) => app.inject({ method: "GET", url: "/v1/drops", remoteAddress: "10.9.9.9" }).then(() => people[i % 4]!.call("POST", "/v1/clicks", { offerId }))));
  expect(rs.filter((r) => r.statusCode !== 200)).toEqual([]);
});
test("login codes lock after five wrong guesses, and cookies refuse other sites", async () => {
  const email = "guess@mail.example";
  const { devCode } = (await app.inject({ method: "POST", url: "/v1/auth/code", payload: { email }, remoteAddress: "9.9.9.9" })).json();
  const wrong = devCode === "000000" ? "000001" : "000000";
  const tryCode = (code: string) => app.inject({ method: "POST", url: "/v1/auth/verify", payload: { email, code }, remoteAddress: "9.9.9.8" });
  for (let i = 0; i < 5; i++) expect((await tryCode(wrong)).statusCode).toBe(400);
  expect((await tryCode(devCode)).statusCode).toBe(400);
  expect((await app.inject({ method: "POST", url: "/v1/auth/logout", payload: {}, cookies: { sid: "x" }, headers: { origin: "https://evil.example" } })).statusCode).toBe(403);
});
test("the feed pages, filters, searches and carries no private fields", async () => {
  const all = (await app.inject("/v1/offers")).json();
  expect(all.items.length).toBeGreaterThan(0);
  expect(JSON.stringify(all)).not.toMatch(/budget|spent|landing|owner/);
  expect((await app.inject("/v1/offers?category=events")).json().items).toEqual([]);
  expect((await app.inject("/v1/offers?q=100%25")).json().items).toEqual([]);
  expect((await app.inject("/v1/offers?cursor=junk")).statusCode).toBe(400);
});
test("the ledger can't be edited, even by hand", async () => {
  await expect(pool.query("update entries set amount_paise = 1")).rejects.toThrow("append-only");
});
