import { randomInt } from "node:crypto";
import type { PoolClient } from "pg";
import type { Connection } from "@cashvapas/shared";
import { seal, token, unseal } from "../crypto";
import { pool, q, tx, type Db } from "../db";
import { bad, HttpError, notFound } from "../errors";
import { emit } from "../events";
import { recordOrder, refundOrder, reverseOrder } from "../rewards";
import { adapter, landingWarning, type Incoming, type Method, type StoreEvent } from "./adapters";
import { safeFetch, Unreachable } from "./safe-fetch";

const LETTERS = "ACDEFGHJKMNPQRTUVWXY3479"; // no lookalikes: people read these out loud
export const shortCode = () => Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join("");

// ---------- Setting up ----------
export async function setUp(brandId: string, method: Method, rawSettings: unknown, pastedSecret?: string) {
  const a = adapter(method), settings = a.settings.parse(rawSettings ?? {});
  if (method === "shopify" && !pastedSecret) throw bad("secret", "Paste the signing secret Shopify shows under your webhooks.");
  return tx(async (c) => {
    // Any change of method or settings has to be proven again before shoppers are sent there.
    await c.query(`insert into connections (brand_id, method, settings) values ($1,$2,$3) on conflict (brand_id) do update
      set method = excluded.method, settings = excluded.settings, status = 'setup', checks = '{}', certified_at = null, test_click = null, fail_streak = 0, problem = null, problem_kind = null`, [brandId, method, settings]);
    // Nothing will ever be reported to us, so there is nothing to prove.
    if (!a.steps.length) await c.query("update connections set status = 'live', certified_at = now() where brand_id = $1", [brandId]);
    if (method === "manual" || !a.verify && !a.steps.length) return { secret: null };
    const secret = pastedSecret ?? `pk_${token(32)}`;
    await c.query("update brands set secret_enc = $2 where id = $1", [brandId, seal(secret)]);
    return { secret: pastedSecret ? null : secret };
  });
}
export async function getConnection(brandId: string): Promise<Connection | null> {
  const [x] = await q(pool, "select x.*, k.code from connections x left join clicks k on k.id = x.test_click where x.brand_id = $1", [brandId]);
  if (!x) return null;
  const log = await q(pool, `select id::text, source, outcome, order_ref "orderRef", reason, created_at at from inbound where brand_id = $1 order by id desc limit 15`, [brandId]);
  const a = adapter(x.method);
  return { method: x.method, status: x.status, problem: x.problem, settings: x.settings, testCode: x.code ?? null, testStarted: !!x.test_click, lastOrderAt: x.last_order_at, log,
    endpoint: x.method === "network" ? `/v1/postback/${brandId}` : x.method === "shopify" || x.method === "woocommerce" ? `/v1/hooks/${brandId}` : null,
    steps: a.steps.map((id) => ({ id, done: !!x.checks[id]?.ok, note: x.checks[id]?.note ?? null })) };
}

// ---------- Certifying ----------
/** Gives the founder a test link. Orders through it prove the connection and never move money. */
export async function startTest(brandId: string, landing: string): Promise<{ url: string; code: string | null }> {
  const [x] = await q(pool, "select * from connections where brand_id = $1", [brandId]);
  if (!x) throw notFound("Choose how your store connects first.");
  const a = adapter(x.method);
  if (!a.steps.length) throw bad("no_test", "This store never reports orders to us, so there’s nothing to test. Open a link and check that your ID is in it.");
  const [k] = await q(pool, `insert into clicks (offer_id, brand_id, user_bps, sharer_bps, platform_bps, order_cap_paise, hold_days, is_test, code) values (null,$1,0,0,0,1,0,true,$2) returning id, code`, [brandId, x.method === "manual" ? shortCode() : null]);
  await pool.query("update connections set test_click = $2, checks = case when status = 'setup' then '{}'::jsonb else checks end where brand_id = $1", [brandId, k.id]);
  const url = a.link(landing, k, x.settings);
  if (a.checksLink) { const r = await checkLink(url); await passed(pool, brandId, "link", r.ok, r.note); }
  return { url, code: k.code };
}
export async function checkLink(url: string): Promise<{ ok: boolean; note: string }> {
  try {
    const r = await safeFetch(url);
    // Some sites block all automated visits. That says nothing about real shoppers, so it can't fail them.
    if ([401, 403, 429].includes(r.status)) return { ok: true, note: "Your site blocks automatic checks, so we couldn’t look at the page. The test order will prove it works." };
    if (r.status >= 400) return { ok: false, note: `Your page answered with error ${r.status}.` };
    if (!landingWarning(r.url)) return { ok: false, note: "Your site redirects and drops our tracking code on the way. Use the final address as your link." };
    return { ok: true, note: "Your page opens and keeps our tracking code." };
  } catch (e) { return { ok: false, note: e instanceof Unreachable ? e.message : "We couldn’t open your page." }; }
}
async function passed(db: Db, brandId: string, step: string, ok: boolean, note: string | null, extra: object = {}) {
  const [x] = await q(db, `update connections set checks = checks || jsonb_build_object($2::text, $3::jsonb) where brand_id = $1 returning *`, [brandId, step, { ok, note, ...extra }]);
  if (x?.status === "setup" && adapter(x.method).steps.every((s) => x.checks[s]?.ok)) await db.query("update connections set status = 'live', certified_at = now(), next_check_at = now() + interval '6 hours' where brand_id = $1", [brandId]);
}
/** Returns an outcome if this message belongs to the test, or null if it's real. */
async function handleTest(brandId: string, e: StoreEvent): Promise<string | null> {
  if (e.type === "ignore") return null;
  return tx(async (c) => {
    const [x] = await q(c, "select * from connections where brand_id = $1 for update", [brandId]);
    const seen = x?.checks.order as { orderId: string; amountPaise: number } | undefined;
    if (e.type === "order") {
      const [k] = e.click ? await q(c, "select is_test from clicks where id = $1 and brand_id = $2", [e.click, brandId]) : [];
      if (!k?.is_test) return null;
      if (e.click !== x?.test_click) throw bad("old_test", "That test link was replaced by a newer one.");
      if (!(e.amountPaise > 0)) throw bad("amount", "The order has no amount.");
      if (seen?.orderId === e.orderId) {
        if (seen.amountPaise !== e.amountPaise) throw bad("changed", "The same order came again with a different amount.");
        await passed(c, brandId, "repeat", true, "Sending an order twice is safe.");
        return "The test order arrived again.";
      }
      await passed(c, brandId, "order", true, `We received test order ${e.orderId}.`, { orderId: e.orderId, amountPaise: e.amountPaise });
      return "The test order arrived.";
    }
    if (!seen || seen.orderId !== e.orderId) return null;
    await passed(c, brandId, "return", true, "We heard about the return.");
    return "The test return arrived.";
  });
}

// ---------- Receiving ----------
const MAX_ORDER = 10_00_00_000_00;
type Result = { id: string; status: string; duplicate?: boolean };
/** Every message from every kind of store ends up here, and every one is written down with its outcome. */
export async function ingest(brandId: string, source: Method, e: StoreEvent): Promise<Result> {
  const log = (outcome: string, reason: string | null) => pool.query("insert into inbound (brand_id, source, outcome, order_ref, reason) values ($1,$2,$3,$4,$5)", [brandId, source, outcome, e.orderId?.slice(0, 100) ?? null, reason?.slice(0, 300) ?? null]);
  try {
    if (e.type === "ignore") { await log("ignored", e.reason); return { id: "", status: "ignored" }; }
    const test = await handleTest(brandId, e);
    if (test) { await log("test", test); if (e.type === "order") await retestClears(brandId); return { id: "test", status: "test" }; }
    if (e.type === "order") {
      if (!e.click) { await log("ignored", "This order didn’t come from Cashvapas."); return { id: "", status: "ignored" }; }
      if (!Number.isSafeInteger(e.amountPaise) || e.amountPaise <= 0) throw bad("amount", "The order has no amount.");
      if (e.amountPaise > MAX_ORDER) throw bad("amount", "Orders over ₹10 crore can’t be recorded.");
      const r = await recordOrder(brandId, { clickId: e.click, orderId: e.orderId, amountPaise: e.amountPaise }, { source, at: e.at });
      await log(r.duplicate ? "repeat" : "recorded", null);
      return r;
    }
    // Webhooks can overtake each other. Callers of our own API are told the order is unknown, so they can send it again.
    const how = { keep: source === "shopify" || source === "woocommerce", at: e.at };
    const r = e.type === "cancel" ? await reverseOrder(brandId, e.orderId, how) : await refundOrder(brandId, e, how);
    if (r.status === "waiting") await log("ignored", "We don’t have this order. If it arrives later, we’ll count this return.");
    else await log("returned", null);
    return r;
  } catch (x) {
    if (x instanceof HttpError) await log("rejected", x.message);
    throw x;
  }
}
/** Webhooks and postbacks: check who sent it, translate it, then treat it like any other. */
export async function receive(brandId: string, via: Method[], m: Incoming): Promise<Result> {
  const denied = new HttpError(401, "bad_signature", "We couldn’t verify who sent this.");
  const [x] = await q(pool, "select x.method, x.settings, b.secret_enc from connections x join brands b on b.id = x.brand_id where x.brand_id = $1", [brandId]);
  if (!x?.secret_enc || !via.includes(x.method)) throw denied;
  const a = adapter(x.method);
  if (!a.verify!(m, unseal(x.secret_enc))) throw denied;
  let e: StoreEvent;
  try { e = a.read!(m, x.settings); } catch { throw bad("invalid", "We couldn’t read that message."); }
  try { return await ingest(brandId, x.method, e); } catch (err) {
    // A store can't fix these by sending again, and most switch a webhook off after repeated errors. It's in the founder's log.
    if (err instanceof HttpError && err.statusCode < 500) return { id: "", status: "rejected" };
    throw err;
  }
}

// ---------- Watching ----------
const HIDE_AFTER = 3;
async function markFailing(c: PoolClient, x: any, kind: "link" | "silent", problem: string) {
  const r = await c.query("update connections set status = 'failing', problem = $2, problem_kind = $3 where brand_id = $1 and status = 'live'", [x.brand_id, problem, kind]);
  if (r.rowCount) await emit(c, "brand.hidden", `${x.brand_id}:${Date.now()}`, x.owner_id, { brand: x.name, why: problem });
}
async function markLive(c: PoolClient, x: any) {
  const r = await c.query("update connections set status = 'live', problem = null, problem_kind = null, fail_streak = 0 where brand_id = $1 and status = 'failing'", [x.brand_id]);
  if (r.rowCount) await emit(c, "brand.back", `${x.brand_id}:${Date.now()}`, x.owner_id, { brand: x.name });
}
/**
 * Checks each certified store about every six hours, and every ten minutes while its page is down.
 * A store that has gone quiet is judged against its own history, so what counts as "quiet" adapts to each one.
 */
export async function checkHealth(look = checkLink, limit = 20): Promise<number> {
  const due = await q(pool, `update connections set next_check_at = now() + interval '10 minutes' where brand_id in (select brand_id from connections where status <> 'setup' and next_check_at <= now() order by next_check_at limit $1 for update skip locked) returning brand_id, method, settings, status, fail_streak, problem_kind`, [limit]);
  await Promise.all(due.map(async (x) => {
    const [b] = await q(pool, "select b.name, b.owner_id, b.website_url, (select landing_url from offers o where o.brand_id = b.id and o.status = 'live' limit 1) landing from brands b where b.id = $1", [x.brand_id]);
    Object.assign(x, b);
    const a = adapter(x.method);
    const page = a.checksLink ? await look(a.link(x.landing ?? x.website_url, { id: "00000000-0000-4000-8000-000000000000", code: null }, x.settings)) : { ok: true, note: "" };
    const silent = await isSilent(x.brand_id);
    await tx(async (c) => {
      const streak = page.ok ? 0 : x.fail_streak + 1;
      await c.query("update connections set fail_streak = $2, next_check_at = now() + make_interval(mins => $3) where brand_id = $1", [x.brand_id, streak, page.ok ? 360 : 10]);
      if (streak >= HIDE_AFTER) await markFailing(c, x, "link", page.note);
      else if (page.ok && silent) await markFailing(c, x, "silent", "Shoppers are visiting, but your store has stopped telling us about orders. Send a test order to check the connection.");
      else if (page.ok && x.status === "failing" && x.problem_kind === "link") await markLive(c, x);
    });
  }));
  return due.length;
}
/** Chance of this many visits with no order, given how this store usually sells, is under 1 in 20,000. */
async function isSilent(brandId: string): Promise<boolean> {
  const [s] = await q(pool, `with last as (select last_order_at t from connections where brand_id = $1),
      past as (select count(*) n from clicks, last where brand_id = $1 and not is_test and not in_person and user_id is not null and created_at between t - interval '90 days' and t),
      sold as (select count(*) n from conversions v join clicks k on k.id = v.click_id and not k.in_person, last where v.brand_id = $1 and v.created_at between t - interval '90 days' and t),
      since as (select count(*) n from clicks, last where brand_id = $1 and not is_test and not in_person and user_id is not null and created_at > t and created_at < now() - interval '2 hours')
    select past.n past, sold.n sold, since.n since from past, sold, since`, [brandId]);
  // Visits × usual order rate = orders we'd expect. Zero when ten are expected is e^-10.
  return s.sold >= 10 && s.past > 0 && (s.since * Math.min(1, s.sold / s.past)) >= 10;
}
/** Called with every real order: a store that sells again is working again. */
export async function heardFrom(c: PoolClient, brandId: string) {
  const [x] = await q(c, "update connections x set last_order_at = now() from brands b where x.brand_id = $1 and b.id = x.brand_id returning x.brand_id, x.status, x.problem_kind, b.name, b.owner_id", [brandId]);
  if (x?.status === "failing" && x.problem_kind === "silent") await markLive(c, x);
}
/** A passing test also clears a silent store. */
export async function retestClears(brandId: string) {
  await tx(async (c) => {
    const [x] = await q(c, "select x.brand_id, x.checks, b.name, b.owner_id from connections x join brands b on b.id = x.brand_id where x.brand_id = $1 and x.status = 'failing' and x.problem_kind = 'silent' for update of x", [brandId]);
    if (x) { await c.query("update connections set last_order_at = now() where brand_id = $1", [brandId]); await markLive(c, x); }
  });
}
