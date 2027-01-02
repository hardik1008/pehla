import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { createHmac } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { FastifyInstance } from "fastify";
vi.hoisted(() => { Object.assign(process.env, { RAZORPAY_KEY_ID: "rzp_test_x", RAZORPAY_KEY_SECRET: "sec", RAZORPAY_WEBHOOK_SECRET: "old-secret,whsec", RAZORPAYX_ACCOUNT: "7878780080316316", RAZORPAY_URL: "http://127.0.0.1:4978", PROMO_PLACES: "2" }); });
import { buildApp } from "../src/app";
import { clearFeedCache } from "../src/feed-cache";
import { pool, q } from "../src/db";
import { migrate } from "../src/migrate";
import { checkPayouts, checkTopups, sendPayouts } from "../src/money";
import { checkBooks, raise, selfCheck, sendAlerts } from "../src/ops";
import { matchBank, matchBankDays } from "../src/safety";
import { confirmDue, createClick, recordOrder } from "../src/rewards";

/** Stands in for Razorpay, following its documented behaviour: one payout per key, and a changed body under the same key is refused. */
const bank = { payouts: new Map<string, any>(), bodies: new Map<string, string>(), links: new Map<string, any>(), payments: [] as any[], settlements: [] as any[], calls: 0, mode: "ok" as "ok" | "lost" | "down" | "keys" | "badvpa" | "refuse", status: "processing" };
const read = async (r: IncomingMessage) => { let s = ""; for await (const c of r) s += c; return s; };
const server = createServer(async (req, res) => {
  const body = await read(req), send = (code: number, o: object) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(o)); }, no = (code: number, description: string, field = "") => send(code, { error: { code: "BAD_REQUEST_ERROR", description, field } });
  bank.calls++;
  if (req.headers.authorization !== `Basic ${Buffer.from("rzp_test_x:sec").toString("base64")}`) return no(401, "The api key provided is invalid");
  if (bank.mode === "down") return no(503, "Down");
  if (bank.mode === "keys") return no(401, "The api key provided is invalid");
  if (req.method === "POST" && req.url === "/v1/payouts") {
    const key = String(req.headers["x-payout-idempotency"] ?? ""), b = JSON.parse(body);
    if (!key) return no(400, "Idempotency key is missing");
    if (bank.mode === "badvpa") return no(400, "Invalid VPA. Please enter a valid Virtual Payment Address");
    if (bank.mode === "refuse") return no(400, "The account number is invalid", "account_number");
    if (bank.bodies.has(key) && bank.bodies.get(key) !== body) return no(400, "Different request body for the same key");
    if (!bank.payouts.has(key)) { bank.bodies.set(key, body); bank.payouts.set(key, { id: `pout_${bank.payouts.size}`, entity: "payout", amount: b.amount, reference_id: b.reference_id, status: bank.status, utr: null, fees: 590 }); }
    if (bank.mode === "lost") return void res.destroy();
    return send(200, bank.payouts.get(key));
  }
  if (req.method === "POST" && req.url === "/v1/payment_links") { const b = JSON.parse(body), id = `plink_${bank.links.size}`; bank.links.set(id, { id, amount: b.amount, amount_paid: 0, currency: "INR", status: "created", reference_id: b.reference_id, short_url: `https://rzp.io/i/${id}`, payments: null }); return send(200, bank.links.get(id)); }
  // Their lists: one page at a time, and only what was made inside the times asked for.
  const u = new URL(req.url!, "http://x"), list = ({ "/v1/payments": bank.payments, "/v1/payouts": [...bank.payouts.values()], "/v1/settlements": bank.settlements } as Record<string, any[]>)[u.pathname];
  if (req.method === "GET" && list) { const at = (p: any) => p.created_at ?? Date.now() / 1000, all = list.filter((p) => at(p) >= +u.searchParams.get("from")! && at(p) <= +u.searchParams.get("to")!), skip = +(u.searchParams.get("skip") ?? 0); return send(200, { entity: "collection", items: all.slice(skip, skip + +(u.searchParams.get("count") ?? 10)) }); }
  if (u.pathname.startsWith("/v1/payments/")) { const p = bank.payments.find((x) => x.id === u.pathname.split("/").at(-1)); return p ? send(200, p) : no(400, "The id provided does not exist"); }
  const one = req.url?.startsWith("/v1/payouts/") ? [...bank.payouts.values()].find((p) => p.id === req.url!.split("/").at(-1)) : bank.links.get(req.url!.split("/").at(-1)!);
  return one ? send(200, one) : no(404, "Not found");
});
let app: FastifyInstance, admin: Me, n = 0;
beforeAll(async () => {
  if (!/test/.test(process.env.DATABASE_URL!)) throw new Error("refusing to wipe a database without 'test' in its name");
  await new Promise<void>((ok) => server.listen(4978, "127.0.0.1", ok));
  await pool.query("drop schema public cascade; create schema public"); await migrate();
  app = await buildApp(); admin = await login("admin@campus.example");
});
afterAll(async () => { await app.close(); await pool.end(); server.close(); });
beforeEach(() => { bank.mode = "ok"; bank.status = "processing"; });
async function login(email = `m${++n}@mail.example`) {
  const ask = (url: string, payload: object) => app.inject({ method: "POST", url, payload, headers: { "x-client": "mobile" } });
  const c = (await ask("/v1/auth/code", { email })).json(), r = (await ask("/v1/auth/verify", { challengeId: c.challengeId, code: c.devCode })).json();
  return { user: r.user, call: (method: any, url: string, payload?: any, headers = {}) => app.inject({ method, url, payload, headers: { authorization: `Bearer ${r.token}`, ...headers } }) };
}
type Me = Awaited<ReturnType<typeof login>>;
async function shop(funds = 100_000_00) {
  const founder = await login(), brandId = (await founder.call("POST", "/v1/studio/brand", { name: `Money ${n}`, tagline: "A fine thing", category: "food", palette: 1, websiteUrl: "https://b.example" })).json().id as string;
  const offerId = (await founder.call("POST", "/v1/studio/offers", { title: "Cashback on all", landingUrl: "https://b.example/shop", publicBps: 5000, memberBps: 5000, sharerBps: 0, orderCapPaise: 1e8, holdDays: 0, budgetPaise: 1e10 })).json().id as string;
  await founder.call("POST", "/v1/studio/connect", { method: "api" }); await pool.query("update connections set status = 'live', certified_at = now() where brand_id = $1", [brandId]);
  await admin.call("POST", `/v1/admin/brands/${brandId}/status`, { status: "approved" }); await admin.call("POST", `/v1/admin/offers/${offerId}/status`, { status: "live" });
  if (funds) await admin.call("POST", `/v1/admin/brands/${brandId}/funds`, { amountPaise: funds, reference: `UTR-${brandId}` });
  return { founder, brandId, offerId };
}
/** Someone with unlocked cashback. */
async function rich(paise: number) {
  const s = await shop(), me = await login(), click = new URL((await createClick(s.offerId, me.user)).url).searchParams.get("cashvapas_click")!;
  await recordOrder(s.brandId, { clickId: click, orderId: `R${n}`, amountPaise: paise * 2 }); await confirmDue(); await pool.query("update users set created_at = now() - interval '30 days' where id = $1", [me.user.id]);
  return me;
}
const withdraw = async (me: Me, amountPaise: number, upi = `p${n}@bank`, key = `key-${n}-${Math.random()}`) => (await me.call("POST", "/v1/payouts", { amountPaise, upi }, { "idempotency-key": key })).json().id as string;
const row = async (id: string) => (await q(pool, "select * from payouts where id = $1", [id]))[0];
const available = async (me: Me) => (await me.call("GET", "/v1/wallet")).json().availablePaise;
const funds = async (me: Me) => (await me.call("GET", "/v1/studio")).json().brand.fundsPaise;
const hook = (event: string, payload: Record<string, any>, secret = "whsec") => { const raw = JSON.stringify({ entity: "event", event, payload: Object.fromEntries(Object.entries(payload).map(([k, v]) => [k, { entity: v }])) }); return app.inject({ method: "POST", url: "/v1/razorpay/webhook", payload: raw, headers: { "content-type": "application/json", "x-razorpay-signature": createHmac("sha256", secret).update(raw).digest("hex") } }); };
const news = (id: string, status: string, more = {}) => hook(`payout.${status}`, { payout: { ...bank.payouts.get(id), status, ...more } });
const alerts = async () => (await q(pool, "select key from alerts where resolved_at is null")).map((a) => a.key as string);
async function sound() {
  expect((await q(pool, "select coalesce(sum(amount_paise),0)::bigint s from entries"))[0].s).toBe(0);
  await checkBooks(); expect(await alerts()).not.toContain("books");
  // Money we say is on its way out is exactly what people are waiting for.
  expect((await q(pool, "select coalesce(sum(e.amount_paise),0)::bigint - (select coalesce(sum(amount_paise),0)::bigint from payouts where status = 'requested') d from entries e join accounts a on a.id = e.account_id where a.kind = 'payout_clearing'"))[0].d).toBe(0);
}
const again = (id: string) => pool.query("update payouts set next_at = now() where id = $1", [id]);

test("a withdrawal sends itself, and their messages settle it once", async () => {
  const me = await rich(500_00), id = await withdraw(me, 300_00);
  expect(await row(id)).toMatchObject({ stage: "queued", flags: [] });
  await sendPayouts(); await sendPayouts();
  expect(await row(id)).toMatchObject({ stage: "sent", status: "requested", attempts: 1 });
  expect(JSON.parse(bank.bodies.get(id)!)).toMatchObject({ amount: 300_00, mode: "UPI", purpose: "cashback", reference_id: id, queue_if_low_balance: true });
  expect(bank.bodies.get(id)).not.toContain(me.user.email); // they don't need it, so they don't get it
  await Promise.all([news(id, "processed", { utr: "UTR1" }), news(id, "processed", { utr: "UTR1" }), news(id, "processed")]);
  expect(await row(id)).toMatchObject({ status: "paid", settled_by: "provider", fee_paise: 590 });
  expect(await available(me)).toBe(200_00); await sound();
});
test("an answer that got lost never pays twice", async () => {
  const me = await rich(500_00), id = await withdraw(me, 300_00), before = bank.payouts.size;
  bank.mode = "lost"; await sendPayouts();
  expect(await row(id)).toMatchObject({ stage: "queued", status: "requested" });
  // Nobody can pay it by hand while it may be on its way.
  expect((await admin.call("POST", `/v1/admin/payouts/${id}/settle`, { status: "paid", reference: "HAND1" })).statusCode).toBe(409);
  bank.mode = "ok"; bank.status = "processed"; await again(id); await sendPayouts();
  expect(bank.payouts.size).toBe(before + 1);
  await news(id, "processed", { utr: "U2" }); expect(await row(id)).toMatchObject({ status: "paid" }); await sound();
});
test("many servers at once send each withdrawal once", async () => {
  const me = await rich(2_000_00), ids = await Promise.all([1, 2, 3, 4].map(() => withdraw(me, 100_00, "many@bank"))), calls = bank.calls;
  await Promise.all(Array.from({ length: 8 }, () => sendPayouts()));
  expect(bank.calls - calls).toBe(4); for (const id of ids) expect((await row(id)).stage).toBe("sent");
  for (const id of ids) await news(id, "processed"); await sound();
});
test("failed, returned and out-of-order messages give the money back exactly once", async () => {
  const me = await rich(1_000_00), a = await withdraw(me, 200_00), b = await withdraw(me, 200_00);
  await sendPayouts();
  await news(a, "failed", { status_details: { description: "Bank is down" } }); await news(a, "reversed"); await news(a, "processed");
  expect(await row(a)).toMatchObject({ status: "failed", reference: "Bank is down" }); expect(await available(me)).toBe(800_00);
  // It arrived, then the bank sent it back days later.
  await news(b, "processed"); await news(b, "reversed"); await news(b, "reversed"); await news(b, "processed");
  expect(await row(b)).toMatchObject({ status: "failed" }); expect(await available(me)).toBe(1_000_00); await sound();
});
test("a wrong UPI ID is returned, but trouble on our side waits for the team", async () => {
  const me = await rich(1_000_00), a = await withdraw(me, 100_00); bank.mode = "badvpa"; await sendPayouts();
  expect(await row(a)).toMatchObject({ status: "failed" }); expect(await available(me)).toBe(1_000_00);
  const b = await withdraw(me, 100_00); bank.mode = "refuse"; await sendPayouts();
  expect(await row(b)).toMatchObject({ status: "requested", stage: "stuck" }); expect(await alerts()).toContain(`payout:${b}`);
  await admin.call("POST", `/v1/admin/payouts/${b}/settle`, { status: "paid", reference: "HAND2" }); expect(await alerts()).not.toContain(`payout:${b}`);
  const c = await withdraw(me, 100_00); bank.mode = "keys"; await sendPayouts();
  expect(await row(c)).toMatchObject({ status: "requested", stage: "queued" }); expect(await alerts()).toContain("payouts.refused");
  bank.mode = "ok"; await again(c); await sendPayouts(); expect(await alerts()).not.toContain("payouts.refused"); await news(c, "processed");
  // First answer lost, then refused: it may have gone out, so a person looks.
  const d = await withdraw(me, 100_00); bank.mode = "lost"; await sendPayouts(); bank.mode = "badvpa"; await again(d); await sendPayouts();
  expect(await row(d)).toMatchObject({ status: "requested", stage: "stuck" }); await news(d, "processed"); await sound();
});
test("a day without an answer stops trying", async () => {
  const me = await rich(200_00), id = await withdraw(me, 100_00); bank.mode = "down"; await sendPayouts();
  await pool.query("update payouts set first_sent_at = now() - interval '21 hours', next_at = now() where id = $1", [id]); const calls = bank.calls; await sendPayouts();
  expect(bank.calls).toBe(calls); expect((await row(id)).stage).toBe("stuck");
  await admin.call("POST", `/v1/admin/payouts/${id}/settle`, { status: "failed", reference: "not there" }); await sound();
});
test("a message that never came is made up for", async () => {
  const me = await rich(200_00), id = await withdraw(me, 100_00); await sendPayouts(); Object.assign(bank.payouts.get(id), { status: "processed", utr: "LATE" });
  await again(id); await checkPayouts(); expect(await row(id)).toMatchObject({ status: "paid", reference: "LATE" }); await sound();
});
test("risky withdrawals wait for a person, and the brake stops everything", async () => {
  const a = await rich(20_000_00), id = await withdraw(a, 6_000_00, "one@bank");
  expect(await row(id)).toMatchObject({ stage: "review", flags: ["large"] });
  const b = await rich(500_00), shared = await withdraw(b, 100_00, "ONE@bank"); expect((await row(shared)).flags).toEqual(["shared_upi"]);
  await sendPayouts(); expect(bank.payouts.has(id)).toBe(false);
  expect((await admin.call("GET", "/v1/admin/queue")).json()).toMatchObject({ payoutMode: "auto" });
  await admin.call("POST", "/v1/admin/payouts/pause", { on: true });
  expect((await admin.call("POST", `/v1/admin/payouts/${id}/settle`, { status: "send" })).statusCode).toBe(200);
  await sendPayouts(); expect(bank.payouts.has(id)).toBe(false);
  await admin.call("POST", "/v1/admin/payouts/pause", { on: false }); await sendPayouts(); expect(bank.payouts.has(id)).toBe(true); await news(id, "processed");
  // Blocking someone holds what hasn't left.
  const c = await rich(500_00), held = await withdraw(c, 100_00); await admin.call("POST", `/v1/admin/people/${c.user.id}/block`, { on: true, reason: "fake orders" });
  await sendPayouts(); expect(await row(held)).toMatchObject({ stage: "review", flags: ["blocked"] });
  for (const x of [shared, held]) await admin.call("POST", `/v1/admin/payouts/${x}/settle`, { status: "failed", reference: "refused" });
  expect((await a.call("POST", "/v1/admin/payouts/pause", { on: true })).statusCode).toBe(403); await sound();
});
test("paying by hand and being told otherwise raises an alarm", async () => {
  const me = await rich(200_00), id = await withdraw(me, 100_00); bank.mode = "lost"; await sendPayouts();
  await pool.query("update payouts set first_sent_at = now() - interval '21 hours', next_at = now() where id = $1", [id]); await sendPayouts();
  await admin.call("POST", `/v1/admin/payouts/${id}/settle`, { status: "failed", reference: "guess" }); await news(id, "processed");
  expect(await alerts()).toContain(`payout:${id}`); expect(await row(id)).toMatchObject({ status: "failed" });
  const other = await withdraw(await rich(200_00), 100_00); await sendPayouts(); await news(other, "processed", { amount: 1 }); expect((await row(other)).status).toBe("requested"); expect(await alerts()).toContain(`payout:${other}`); await news(other, "processed"); await sound();
});
test("only real messages count", async () => {
  const me = await rich(200_00), id = await withdraw(me, 100_00); await sendPayouts();
  expect((await hook("payout.processed", { payout: { ...bank.payouts.get(id), status: "processed" } }, "wrong")).statusCode).toBe(401);
  expect((await app.inject({ method: "POST", url: "/v1/razorpay/webhook", headers: { "content-type": "application/json" } })).statusCode).toBe(401);
  for (const junk of [{}, { payout: {} }, { payout: { id: "x", reference_id: "'; drop table" } }, { payment_link: { id: 5 } }]) expect((await hook("payout.processed", junk)).statusCode).toBe(200);
  for (const e of ["payment_link.paid", "refund.processed", "payment.dispute.lost", "other.thing"]) expect((await hook(e, {})).statusCode, e).toBe(200);
  expect((await hook("payout.processed", { payout: { ...bank.payouts.get(id), status: "processed" } }, "old-secret")).statusCode).toBe(200); // both secrets work while changing over
  expect((await row(id)).status).toBe("paid");
});

const pay = (linkId: string, id = `pay_${linkId}`, over = {}) => { const l = bank.links.get(linkId); Object.assign(l, { status: "paid", amount_paid: l.amount, payments: [{ payment_id: id, status: "captured", amount: l.amount }], ...over }); return hook("payment_link.paid", { payment_link: l, payment: { id, fee: 2360, amount: l.amount } }); };
const linkOf = async (id: string) => (await q(pool, "select link_id from topups where id = $1", [id]))[0].link_id as string;
test("a founder adds money, and it counts once however we hear of it", async () => {
  const s = await shop(0), t = (await s.founder.call("POST", "/v1/studio/topups", { amountPaise: 5_000_00 })).json(); expect(t.url).toMatch(/^https:\/\/rzp\.io/);
  expect((await s.founder.call("POST", `/v1/studio/topups/${t.id}/check`, {})).json().status).toBe("open"); expect(await funds(s.founder)).toBe(0);
  const l = await linkOf(t.id); await Promise.all([pay(l), pay(l), s.founder.call("POST", `/v1/studio/topups/${t.id}/check`, {}), pay(l)]);
  expect(await funds(s.founder)).toBe(5_000_00); expect((await s.founder.call("GET", "/v1/studio/topups")).json().topups).toMatchObject([{ status: "paid", amountPaise: 5_000_00 }]);
  // Their message never came: our own check finds it.
  const u = (await s.founder.call("POST", "/v1/studio/topups", { amountPaise: 1_000_00 })).json(), m = bank.links.get(await linkOf(u.id)); Object.assign(m, { status: "paid", amount_paid: m.amount, payments: [{ payment_id: "pay_quiet", status: "captured" }] });
  await pool.query("update topups set next_check_at = now()"); await checkTopups(); expect(await funds(s.founder)).toBe(6_000_00);
  const other = await shop(0); expect((await other.founder.call("POST", `/v1/studio/topups/${t.id}/check`, {})).statusCode).toBe(404); await sound();
});
test("a payment that doesn't match credits nothing", async () => {
  const s = await shop(0), t = (await s.founder.call("POST", "/v1/studio/topups", { amountPaise: 5_000_00 })).json(); await pay(await linkOf(t.id), "pay_low", { amount_paid: 100 });
  expect(await funds(s.founder)).toBe(0); expect(await alerts()).toContain(`topup:${t.id}`);
  for (const amountPaise of [100, 499_99, 6_00_000_00, 700.5]) expect((await s.founder.call("POST", "/v1/studio/topups", { amountPaise })).statusCode).toBe(400);
  bank.mode = "down"; expect((await s.founder.call("POST", "/v1/studio/topups", { amountPaise: 5_000_00 })).statusCode).toBe(502);
});
test("refunded and disputed top-ups leave the startup's funds once", async () => {
  const s = await shop(0), t = (await s.founder.call("POST", "/v1/studio/topups", { amountPaise: 5_000_00 })).json(); await pay(await linkOf(t.id), "pay_back");
  const r = { id: "rfnd_1", payment_id: "pay_back", amount: 2_000_00 }; await Promise.all([hook("refund.processed", { refund: r }), hook("refund.processed", { refund: r })]); expect(await funds(s.founder)).toBe(3_000_00);
  await hook("payment.dispute.lost", { dispute: { id: "disp_1", payment_id: "pay_back", amount: 3_000_00, amount_deducted: 3_000_00 } }); expect(await funds(s.founder)).toBe(0);
  await hook("refund.processed", { refund: { id: "rfnd_x", payment_id: "pay_nobody", amount: 100 } }); expect(await alerts()).toContain("back:rfnd_x"); await sound();
});
test("sponsored places are paid for, limited and labelled", async () => {
  const [a, b, c] = [await shop(1_000_00), await shop(), await shop()];
  expect((await a.founder.call("POST", "/v1/studio/promote", { offerId: a.offerId, days: 4 })).statusCode).toBe(400); // can't afford it
  expect((await b.founder.call("POST", "/v1/studio/promote", { offerId: a.offerId, days: 1 })).statusCode).toBe(404); // not theirs
  const tries = await Promise.all([a, a, b, c].map((s) => s.founder.call("POST", "/v1/studio/promote", { offerId: s.offerId, days: 2 })));
  expect(tries.map((t) => t.statusCode).filter((x) => x === 200)).toHaveLength(2);
  clearFeedCache(); const first = (await app.inject("/v1/offers")).json(); expect(first.sponsored).toHaveLength(2);
  expect((await app.inject("/v1/offers?q=money")).json().sponsored).toEqual([]); // searches aren't for sale
  expect((await q(pool, "select sum(amount_paise)::bigint s from promotions"))[0].s).toBe(4 * 300_00); await sound();
});
test("a campus claims its people by verified email only", async () => {
  const early = await login("asha@north.edu.example"); expect(early.user.isMember).toBe(false);
  const add = (c: object) => admin.call("POST", "/v1/admin/campuses", c);
  expect((await add({ name: "North Campus", city: "Delhi", domains: ["gmail.com"] })).statusCode).toBe(409);
  expect((await add({ name: "North Campus", city: "Delhi", domains: ["@north.edu.example"] })).statusCode).toBe(200);
  expect((await add({ name: "Other", city: "Pune", domains: ["north.edu.example"] })).json().code).toBe("domain");
  expect((await early.call("GET", "/v1/me")).json().user.isMember).toBe(true); expect((await login("dev@north.edu.example")).user.isMember).toBe(true); expect((await login("x@notnorth.edu.example")).user.isMember).toBe(false);
  await pool.query("update brands set campus_id = (select id from campuses limit 1) where id = (select id from brands order by created_at limit 1)"); clearFeedCache();
  expect((await app.inject("/v1/offers?campus=north-campus")).json().items).toHaveLength(1); expect((await app.inject("/v1/offers?campus=nowhere")).json().items).toHaveLength(0);
  expect((await early.call("POST", "/v1/admin/campuses", { name: "Mine", city: "Goa", domains: ["mine.example"] })).statusCode).toBe(403);
});
test("problems reach the team once, and again only if they come back", async () => {
  await pool.query("delete from alerts"); const sent: string[] = [], send = async (_to: string, s: string) => { sent.push(s); };
  for (let i = 0; i < 5; i++) await raise("x", "Something broke", "detail"); await sendAlerts(send); await sendAlerts(send); expect(sent).toEqual(["Something broke"]);
  await admin.call("POST", "/v1/admin/alerts/resolve", { key: "x" }); await raise("x", "Something broke"); await sendAlerts(send); expect(sent).toHaveLength(2);
  await raise("y", "Second"); await expect(sendAlerts(async () => { throw new Error("mail down"); })).rejects.toThrow(); await sendAlerts(send); expect(sent.at(-1)).toBe("Second");
  await pool.query("insert into heartbeats values ('backup', now() - interval '2 days')"); await selfCheck(); expect(await alerts()).toContain("backup");
  await pool.query("update heartbeats set at = now()"); await selfCheck(); expect(await alerts()).not.toContain("backup");
  // A quiet mistake in the books is found.
  await pool.query("update accounts set balance_paise = balance_paise + 1 where id = (select min(id) from accounts where kind = 'brand_funds')"); await checkBooks(); expect(await alerts()).toContain("books");
  await pool.query("update accounts set balance_paise = balance_paise - 1 where id = (select min(id) from accounts where kind = 'brand_funds')"); await checkBooks(); expect(await alerts()).not.toContain("books");
});
test("growth numbers leave out founders buying from themselves, and exports are safe to open", async () => {
  const s = await shop(), me = await login(), buy = async (who: Me, id: string, ago: number) => { const k = new URL((await createClick(s.offerId, who.user)).url).searchParams.get("cashvapas_click")!; const v = await recordOrder(s.brandId, { clickId: k, orderId: id, amountPaise: 1_000_00 }); await pool.query("update conversions set created_at = now() - make_interval(days => $2) where id = $1", [v.id, ago]); };
  await buy(me, "G1", 80); await buy(me, "G2", 40); await buy(await login(), "G3", 80); await buy(s.founder, "G4", 80);
  const g = (await admin.call("GET", "/v1/admin/growth")).json(); expect(g).toMatchObject({ ripeBuyers: 2, cameBack: 1 }); expect(g.months).toHaveLength(12);
  expect(g.cohorts.reduce((t: number, c: any) => t + c.size, 0)).toBe(new Set((await q(pool, "select v.user_id u from conversions v join brands b on b.id = v.brand_id where v.status <> 'reversed' and v.user_id is distinct from b.owner_id")).map((r) => r.u)).size);
  await pool.query("update brands set name = '=HYPERLINK(1)' where id = $1", [s.brandId]); const t = (await s.founder.call("POST", "/v1/studio/topups", { amountPaise: 5_000_00 })).json(); await pay(await linkOf(t.id), "pay_csv");
  const month = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7), csv = (what: string) => admin.call("GET", `/v1/admin/export?what=${what}&month=${month}`).then((r) => r.json().csv as string);
  expect(await csv("topups")).toContain("'=HYPERLINK(1)"); expect(await csv("withdrawals")).toContain("@bank"); expect(await csv("fees")).toContain("Sponsored places");
  expect((await me.call("GET", `/v1/admin/export?what=fees&month=${month}`)).statusCode).toBe(403);
});
test("people can take their own data, and nobody else's", async () => {
  const me = await rich(500_00); await withdraw(me, 100_00, "export@bank"); const d = (await me.call("GET", "/v1/account/export")).json();
  expect(d.account.email).toBe(me.user.email); expect(d.orders).toHaveLength(1); expect(d.withdrawals).toMatchObject([{ upi: "export@bank", rupees: 100 }]); expect((await app.inject("/v1/account/export")).statusCode).toBe(401);
  await pool.query("update sessions set confirmed_at = 'epoch' where user_id = $1", [me.user.id]); expect((await me.call("GET", "/v1/account/export")).statusCode).toBe(403);
});
test("our books are compared with the bank's every day, and each difference is named", async () => {
  await pool.query("update payouts set settled_at = now() - interval '40 days' where settled_at is not null"); await pool.query("update topups set paid_at = now() - interval '40 days' where paid_at is not null"); for (const p of bank.payouts.values()) p.created_at = 1;
  const s = await shop(0), day = "2026-03-10", at = (time: string) => Date.parse(`${day}T${time}+05:30`) / 1000, pay = (id: string, amount: number, more = {}) => bank.payments.push({ id, amount, status: "captured", amount_refunded: 0, created_at: at("12:00:00"), ...more });
  const credit = (id: string, amount: number, time = "12:01:00") => pool.query("insert into topups (brand_id, user_id, amount_paise, status, paid_at, payment_id) values ($1,$2,$3,'paid',to_timestamp($4),$5)", [s.brandId, s.founder.user.id, amount, at(time), id]);
  for (let i = 0; i < 130; i++) pay(`pay_f${i}`, 1, { status: "failed" }); // more than one page, and none of them money
  pay("bm_ok", 500_00); await credit("bm_ok", 500_00); pay("bm_night", 200_00, { created_at: at("00:00:00") - 30 }); await credit("bm_night", 200_00, "00:00:20"); bank.settlements.push({ id: "s1", status: "processed", amount: 480_00, created_at: at("18:00:00") });
  expect(await matchBank(day)).toEqual([]); expect(await alerts()).not.toContain(`bank:${day}`);
  pay("bm_lost", 300_00); pay("bm_short", 900_00); await credit("bm_short", 9_000_00); await credit("bm_ghost", 700_00); pay("bm_back", 400_00, { amount_refunded: 400_00 }); await credit("bm_back", 400_00); bank.payouts.set("odd", { id: "pout_odd", amount: 250_00, reference_id: "not-ours", status: "processed", created_at: at("13:00:00") });
  expect((await matchBank(day)).map((p) => p.id).sort()).toEqual(["bm_back", "bm_ghost", "bm_lost", "bm_short", "pout_odd"]); expect(await alerts()).toContain(`bank:${day}`);
  expect((await admin.call("GET", "/v1/admin/money")).json().bankDays.find((d: any) => d.day === day)).toMatchObject({ payments: 4, payouts: 1, settledPaise: 480_00, problems: { length: 5 } });
  // It fills in the days it missed, and a day when they were unreachable is tried again, not called fine.
  bank.mode = "down"; await expect(matchBankDays()).rejects.toThrow(); expect(await q(pool, "select 1 from bank_days where day > '2026-04-01'")).toEqual([]); bank.mode = "ok"; expect(await matchBankDays()).toBe(7); expect(await matchBankDays()).toBe(0);
});
