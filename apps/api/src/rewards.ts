import { GIFT_CARDS, GIFT_STEP, inr, points, splitOrder, type Reward, type Terms } from "@cashvapas/shared";
import { config } from "./config";
import type { PoolClient } from "pg";
import { q, tx, pool, type Db } from "./db";
import { adapter, withoutTags } from "./connect/adapters";
import { seal, unseal } from "./crypto";
import { heardFrom, shortCode } from "./connect/engine";
import { bad, conflict, HttpError, notFound } from "./errors";
import { useClaim } from "./drops";
import { emit } from "./events";
import { balance, post } from "./ledger";
import { WORKS_FOR } from "./team";
import { payoutFlags } from "./money";
import { payoutsOn } from "./razorpay";

export const SUSPENDED = () => conflict("suspended", "Your startup is suspended, so sales can’t be added right now. Write to us from Help.");
/** What an offer can still pay out: what's left of its budget, or of the startup's money if that's less. */
const ROOM = "least(o.budget_paise - o.spent_paise, coalesce(a.balance_paise, 0) + b.credit_paise)";
/** How much of one order counts, in whole tens of rupees. Never more than the startup can pay for, so a visit can't be promised money that isn't there. */
export const capFor = (bps = "o.member_bps") => `(case when b.kind = 'partner' then o.order_cap_paise else least(o.order_cap_paise, floor(greatest(${ROOM}, 0) * 10000.0 / greatest(${bps} + o.sharer_bps + o.platform_bps, 1) / 1000) * 1000)::bigint end)`;
/** Our team said yes, and the owner has the page switched on. */
export const VISIBLE = "b.status = 'approved' and b.listing = 'published'";
/** Shared by offers and drops. Chosen items only work where a person checks the bill, because a website tells us the total and nothing else. Expects aliases o (offers), b (brands), a (brand_funds account). */
export const OFFER_IS_OPEN = `o.status = 'live' and ${VISIBLE} and (o.starts_at is null or o.starts_at <= now()) and (o.ends_at is null or o.ends_at > now()) and ${ROOM} > 0 and ${capFor()} >= greatest(10000, o.min_order_paise)
  and exists (select 1 from connections x where x.brand_id = b.id and x.status = 'live' and (x.method = 'manual' or o.product_ids = '{}'))`;
/** What a visit was promised, from its own row. A drop place has its own rate, so a fixed reward doesn't apply to it. */
export const termsOf = (k: any, drop = false): Terms => ({ reward: k.reward, userBps: k.user_bps, sharerBps: k.sharer_bps, platformBps: k.platform_bps, orderCapPaise: k.order_cap_paise, minOrderPaise: k.min_order_paise, flatPaise: drop ? null : k.flat_paise });
const LOW_FUNDS = 500_00;
export async function resolveSharer(ref?: string): Promise<string | null> {
  return ref ? (await q(pool, "select id from users where ref_code = $1", [ref]))[0]?.id ?? null : null;
}
export type Visit = { url: string; code: string | null };
/** Six letters and numbers a customer can read out to the seller. */
export async function giveCode(db: Db, clickId: string): Promise<string> {
  for (let i = 0; i < 5; i++) { const [k] = await q(db, "update clicks set code = $2 where id = $1 and not exists (select 1 from clicks where code = $2) returning code", [clickId, shortCode()]); if (k) return k.code; }
  throw new Error("no free visit code");
}
/** Where to send the shopper, in whatever form their store understands. */
export async function visit(db: Db, offer: { brand_id: string; landing_url: string; coupon: string | null }, clickId: string): Promise<Visit> {
  const [x] = await q(db, "select method, settings from connections where brand_id = $1", [offer.brand_id]);
  const landing = new URL(offer.landing_url);
  if (offer.coupon) landing.searchParams.set("coupon", offer.coupon);
  let code: string | null = null;
  if (x.method === "manual") code = await giveCode(db, clickId);
  return { url: adapter(x.method).link(landing.toString(), { id: clickId, code }, x.settings), code };
}
type Who = { id: string; isMember: boolean } | null;
/** Points and money never share an account. */
const waitingIn = (r: Reward) => r === "points" ? "points_pending" as const : "user_pending" as const;
const readyIn = (r: Reward) => r === "points" ? "points_available" as const : "user_available" as const;

/** `landing` is a product page at the same store, for a deal. */
export async function createClick(offerId: string, user: Who, ref?: string, how: { landing?: string; app?: boolean } = {}): Promise<Visit> {
  const { o, id } = await openVisit(pool, offerId, user, ref, how);
  // A pasted link can carry someone else’s partner ID. The sale has to count for this visit.
  return visit(pool, how.landing ? { brand_id: o.brand_id, landing_url: withoutTags(how.landing), coupon: null } : o, id);
}
/** Fixes who is buying and on what terms. `inPerson` means they are at the stall, so there is nowhere to send them. */
export async function openVisit(db: Db, offerId: string, user: Who, ref?: string, how: { app?: boolean; inPerson?: boolean } = {}): Promise<{ o: any; id: string }> {
  const sharer = await resolveSharer(ref);
  const [o] = await q(db, `
    select o.*, ${capFor()} order_cap_paise, ${ROOM} room, b.owner_id, b.reward, b.in_app, b.name, ${WORKS_FOR("b.id", "$2::uuid")} as works_here, ${WORKS_FOR("b.id", "$3::uuid")} as sharer_works_here from offers o join brands b on b.id = o.brand_id
    left join accounts a on a.kind = 'brand_funds' and a.owner_id = b.id
    where o.id = $1 and ${OFFER_IS_OPEN}`, [offerId, user?.id ?? null, sharer]);
  if (!o) throw notFound("This offer has ended.");
  if (how.app && !o.in_app) throw conflict("web_only", `${o.name} doesn’t allow its links in apps. Open it from our website.`);
  // A store that gives nothing back has nothing to match to a person, so we don’t keep who visited.
  if (o.reward === "none") user = null;
  // Founders and their employees can't earn on their own brand, and nobody earns by sharing with themselves.
  const sharerId = sharer && sharer !== user?.id && sharer !== o.owner_id && !o.sharer_works_here ? sharer : null;
  const userBps = !user || user.id === o.owner_id || o.works_here ? 0 : user.isMember ? o.member_bps : o.public_bps;
  const [click] = await q(db, `
    insert into clicks (offer_id, brand_id, user_id, sharer_id, user_bps, sharer_bps, platform_bps, order_cap_paise, hold_days, reward, in_person, offer_version, min_order_paise, flat_paise)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`,
    [o.id, o.brand_id, user?.id ?? null, sharerId, userBps, sharerId ? o.sharer_bps : 0, o.platform_bps, o.order_cap_paise, o.hold_days, o.reward, !!how.inPerson, o.version, o.min_order_paise, o.flat_paise]);
  return { o, id: click.id };
}

/** Even for food: long enough to put a wrong amount right, and for a bad top-up to show. */
const MIN_IN_PERSON_DAYS = 1;

/** A brand reports an order. Safe to retry: the same order id always returns the same conversion. */
export async function recordOrder(brandId: string, input: { clickId: string; orderId: string; amountPaise: number }, how: { source?: string; asOf?: Date; at?: string; c?: PoolClient } = {}) {
  const run = async (c: PoolClient) => {
    const [k] = await q(c, `select *, created_at > coalesce($4, now()) - make_interval(days => $3) as fresh from clicks where id = $1 and brand_id = $2 and not is_test`,
      [input.clickId, brandId, config.attributionDays, how.asOf ?? null]);
    if (!k) throw notFound("Unknown click id for this brand.");
    // Taken first, so nobody can report this visit's order as missing while we are recording it.
    await lockVisit(c, k.id);
    const waiting = await q(c, "select id, amount_paise from missing_orders where click_id = $1 and status in ('open','escalated') for update", [k.id]), reports = waiting.map((m) => m.id);
    // A chat seller types the amount themselves. Typing a much smaller one mustn't quietly settle what the customer says they paid.
    const typed = how.source === "manual" || how.source === "place";
    // A connected store still tells us about orders already on their way, and their cashback waits. Nobody types in new ones.
    if (typed && (await q(c, "select 1 from brands where id = $1 and status = 'suspended'", [brandId])).length) throw SUSPENDED();
    const said = typed && waiting.find((m) => input.amountPaise < m.amount_paise * 0.7);
    if (said) throw conflict("amount_differs", `Your customer says they paid ${inr(said.amount_paise)}. If that’s wrong, answer No to their order and say why.`);
    if (typed && (await q(c, "select 1 from conversions where click_id = $1 and checked_at is not null", [k.id])).length) throw conflict("checked", "Our team has already checked this order, so it can’t be entered again.");
    await lockOrder(c, brandId, input.orderId);
    const existing = async () => {
      const [old] = await q(c, "select id, status, amount_paise, click_id from conversions where brand_id = $1 and external_id = $2", [brandId, input.orderId]);
      if (old && (old.amount_paise !== input.amountPaise || old.click_id !== input.clickId)) throw conflict("order_mismatch", "This order id was already reported with different details.");
      return old && { id: old.id as string, status: old.status as string, duplicate: true };
    };
    if (how.source !== "missing") {
      // Already approved as a missing order? Shoppers know it by another number and count delivery in the price, so match it by visit and amount.
      const [m] = (await existing()) ? [] : await q(c, "select id, status from conversions where click_id = $1 and source = 'missing' and $2 between amount_paise * 0.7 and amount_paise order by created_at limit 1 for update", [k.id, input.amountPaise]);
      if (m) {
        // From here on it goes by the store's number, so the store can still send it back.
        await c.query("update conversions set external_id = $2, amount_paise = $3, source = $4 where id = $1", [m.id, input.orderId, input.amountPaise, how.source ?? "api"]);
        if (!k.in_person) await heardFrom(c, brandId); // a sale at the stall says nothing about the website
        return { id: m.id as string, status: (await applyEarly(c, brandId, input.orderId, how.at)) ?? (m.status as string), duplicate: true };
      }
    }
    let claimId: string | null = null, userBps = k.user_bps;
    if (k.claim_id && k.fresh) {
      // Locking the claim makes copies of the same order wait here, so a retry can't use up the place twice.
      await c.query("select 1 from claims where id = $1 for update", [k.claim_id]);
      const old = await existing();
      if (old) return old;
      if (await useClaim(c, k.claim_id)) claimId = k.claim_id; else userBps = k.base_user_bps;
    }
    const s = splitOrder(input.amountPaise, termsOf({ ...k, user_bps: userBps }, !!claimId));
    const [v] = k.fresh ? await q(c, `
      insert into conversions (click_id, brand_id, offer_id, external_id, user_id, sharer_id, amount_paise, cashback_paise, sharer_paise, platform_paise, confirm_at, claim_id, user_bps, source, reward)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now() + make_interval(days => $11), $12, $13, $14, $15) on conflict (brand_id, external_id) do nothing returning id, status, confirm_at`,
      [k.id, brandId, k.offer_id, input.orderId, k.user_id, k.sharer_id, input.amountPaise, s.cashback, s.sharer, s.platform, k.in_person ? Math.max(k.hold_days, MIN_IN_PERSON_DAYS) : k.hold_days, claimId, userBps, how.source ?? "api", k.reward]) : [];
    if (!v) {
      const old = await existing();
      if (!old) throw bad("click_expired", `Clicks count for ${config.attributionDays} days. This one is older.`);
      return old;
    }
    await post(c, `order:${v.id}`, [
      { kind: "brand_funds", owner: brandId, amount: -s.cost },
      { kind: waitingIn(k.reward), owner: k.user_id, amount: s.cashback },
      { kind: "user_pending", owner: k.sharer_id, amount: s.sharer },
      { kind: "platform_pending", amount: s.platform },
    ]);
    await c.query("update offers set spent_paise = spent_paise + $2 where id = $1", [k.offer_id, s.cost]);
    const [b] = await q(c, "select name, owner_id, (select count(*) from (select 1 from conversions where brand_id = $1 limit 2) x) n from brands where id = $1", [brandId]);
    const unlocks = v.confirm_at.toISOString(), left = await balance(c, "brand_funds", brandId);
    if (s.cashback) await emit(c, "cashback.tracked", `${v.id}:buyer`, k.user_id, { brand: b.name, paise: s.cashback, sharer: false, unlocks, points: k.reward === "points" });
    if (s.sharer) await emit(c, "cashback.tracked", `${v.id}:sharer`, k.sharer_id, { brand: b.name, paise: s.sharer, sharer: true, unlocks });
    if (b.n === 1) await emit(c, "brand.first_order", brandId, b.owner_id, { brand: b.name, paise: input.amountPaise });
    if (left < LOW_FUNDS && left + s.cost >= LOW_FUNDS) await emit(c, "brand.low_funds", v.id, b.owner_id, { brand: b.name, paise: Math.max(0, left) });
    if (k.user_id) {
      // Customer numbers are handed out one at a time, so they never repeat.
      await c.query("select 1 from brands where id = $1 for no key update", [brandId]);
      const [n] = await q(c, "insert into customers (brand_id, user_id, number) select $1, $2, coalesce(max(number), 0) + 1 from customers where brand_id = $1 on conflict do nothing returning number", [brandId, k.user_id]);
      if (n) await c.query("update brands set customers = customers + 1 where id = $1", [brandId]);
    }
    if (how.source !== "missing") {
      await c.query("update missing_orders set status = 'approved', decided_at = now() where id = any($1) and status in ('open','escalated')", [reports]);
      if (!k.in_person) await heardFrom(c, brandId); // a sale at the stall says nothing about the website
    }
    return { id: v.id as string, status: (await applyEarly(c, brandId, input.orderId, how.at)) ?? (v.status as string), duplicate: false };
  };
  return how.c ? run(how.c) : tx(run);
}
/** Reports, decisions and orders from one visit wait for each other. Take this before any row. */
export const lockVisit = (c: PoolClient, clickId: string) => c.query("select pg_advisory_xact_lock(hashtextextended($1, 17))", [clickId]);
/** Everything about one order happens one at a time, even before we have a row to lock. */
const lockOrder = (c: PoolClient, brandId: string, orderId: string) => c.query("select pg_advisory_xact_lock(hashtextextended($1, 13))", [`${brandId}:${orderId}`]);
/** `keep` holds on to a return for an order we haven't heard of yet. `at` is when the store says it changed. */
type ReturnHow = { c?: PoolClient; keep?: boolean; at?: string };
const early = async (c: PoolClient, brandId: string, orderId: string, how: ReturnHow, r?: { refundId: string; amountPaise: number; soFar?: boolean }) => {
  if (!how.keep) throw notFound("Unknown order id.");
  await c.query("insert into early_returns (brand_id, order_ref, refund_id, amount_paise, so_far, at) values ($1,$2,$3,$4,$5,$6) on conflict do nothing", [brandId, orderId, r?.refundId ?? "", r?.amountPaise ?? null, !!r?.soFar, how.at ?? null]);
  return { id: "", status: "waiting" };
};
async function applyEarly(c: PoolClient, brandId: string, orderId: string, at?: string): Promise<string | undefined> {
  // If the store says the order changed after the return, the order is the newer word.
  const rows = await q(c, "with gone as (delete from early_returns where brand_id = $1 and order_ref = $2 returning *) select * from gone where at is null or $3::timestamptz is null or at > $3 order by created_at", [brandId, orderId, at ?? null]);
  let status: string | undefined;
  for (const r of rows) try {
    status = (r.refund_id ? await refundOrder(brandId, { orderId, refundId: r.refund_id, amountPaise: r.amount_paise, soFar: r.so_far }, { c }) : await reverseOrder(brandId, orderId, { c })).status;
  } catch (e) { if (!(e instanceof HttpError)) throw e; } // already released: too late to take back
  return status;
}

/** Part of an order came back. Cashback is worked out again on what the shopper kept. */
export async function refundOrder(brandId: string, r: { orderId: string; refundId: string; amountPaise: number; soFar?: boolean }, how: ReturnHow = {}): Promise<{ id: string; status: string }> {
  if (!Number.isSafeInteger(r.amountPaise) || r.amountPaise <= 0) throw bad("amount", "The refund has no amount.");
  const run = async (c: PoolClient) => {
    await lockOrder(c, brandId, r.orderId);
    const [v] = await q(c, "select v.*, b.name, k.sharer_bps, k.platform_bps, k.order_cap_paise, k.min_order_paise, k.flat_paise from conversions v join brands b on b.id = v.brand_id join clicks k on k.id = v.click_id where v.brand_id = $1 and v.external_id = $2 for update of v", [brandId, r.orderId]);
    if (!v) return early(c, brandId, r.orderId, how, r);
    const [old] = await q(c, "select 1 from refunds where brand_id = $1 and refund_id = $2", [brandId, r.refundId]);
    if (old || v.status === "reversed") return { id: v.id, status: v.status };
    if (v.checked_at) throw conflict("checked", "Our team has checked this order, so it can’t be changed here. Write to us if something is wrong.");
    if (v.status === "confirmed") throw conflict("already_confirmed", "The return window has closed and the cashback was released.");
    const refunded = Math.min(v.amount_paise, r.soFar ? Math.max(v.refunded_paise, r.amountPaise) : v.refunded_paise + r.amountPaise);
    if (refunded === v.refunded_paise) return { id: v.id, status: v.status };
    if (refunded === v.amount_paise) return reverseOrder(brandId, r.orderId, { c }); // nothing kept: the same as cancelling
    const s = splitOrder(v.amount_paise - refunded, termsOf(v, !!v.claim_id));
    const back = { user: v.cashback_paise - s.cashback, sharer: v.sharer_paise - s.sharer, platform: v.platform_paise - s.platform }, cost = back.user + back.sharer + back.platform;
    // The same refund, sent for another order at the same moment, may have got here first.
    if (!(await c.query("insert into refunds (brand_id, refund_id, conversion_id, amount_paise) values ($1,$2,$3,$4) on conflict do nothing", [brandId, r.refundId, v.id, r.amountPaise])).rowCount) return { id: v.id, status: v.status };
    await c.query("update conversions set refunded_paise = $2, cashback_paise = $3, sharer_paise = $4, platform_paise = $5 where id = $1", [v.id, refunded, s.cashback, s.sharer, s.platform]);
    await post(c, `refund:${brandId}:${r.refundId}`, [
      { kind: waitingIn(v.reward), owner: v.user_id, amount: -back.user }, { kind: "user_pending", owner: v.sharer_id, amount: -back.sharer },
      { kind: "platform_pending", amount: -back.platform }, { kind: "brand_funds", owner: brandId, amount: cost }]);
    await c.query("update offers set spent_paise = spent_paise - $2 where id = $1", [v.offer_id, cost]);
    if (back.user) await emit(c, "cashback.reduced", `${r.refundId}:${v.id}`, v.user_id, { brand: v.name, paise: s.cashback, points: v.reward === "points" });
    return { id: v.id, status: v.status };
  };
  return how.c ? run(how.c) : tx(run);
}

/** Only people who kept something they bought can have a review up. Otherwise an order made and returned could buy one. */
async function dropReview(c: PoolClient, brandId: string, userId: string | null) {
  if (!userId || (await q(c, "select 1 from conversions where brand_id = $1 and user_id = $2 and status <> 'reversed' limit 1", [brandId, userId])).length) return;
  await c.query("select 1 from brands where id = $1 for no key update", [brandId]);
  const [r] = await q(c, "delete from reviews where brand_id = $1 and user_id = $2 and not hidden returning rating", [brandId, userId]);
  if (r) await c.query("update brands set rating_sum = rating_sum - $2, rating_count = rating_count - 1 where id = $1", [brandId, r.rating]);
}
export async function reverseOrder(brandId: string, orderId: string, how: ReturnHow = {}): Promise<{ id: string; status: string }> {
  const run = async (c: PoolClient) => {
    await lockOrder(c, brandId, orderId);
    const [v] = await q(c, "select v.*, b.name from conversions v join brands b on b.id = v.brand_id where v.brand_id = $1 and v.external_id = $2 for update of v", [brandId, orderId]);
    if (!v) return early(c, brandId, orderId, how);
    if (v.status === "reversed") return { id: v.id, status: "reversed" };
    if (v.checked_at) throw conflict("checked", "Our team has checked this order, so it can’t be changed here. Write to us if something is wrong.");
    if (v.status === "confirmed") throw conflict("already_confirmed", "The return window has closed and the cashback was released.");
    const cost = v.cashback_paise + v.sharer_paise + v.platform_paise;
    await c.query("update conversions set status = 'reversed' where id = $1", [v.id]);
    await post(c, `reverse:${v.id}`, [
      { kind: waitingIn(v.reward), owner: v.user_id, amount: -v.cashback_paise },
      { kind: "user_pending", owner: v.sharer_id, amount: -v.sharer_paise },
      { kind: "platform_pending", amount: -v.platform_paise },
      { kind: "brand_funds", owner: brandId, amount: cost },
    ]);
    await c.query("update offers set spent_paise = spent_paise - $2 where id = $1", [v.offer_id, cost]);
    if (v.cashback_paise) await emit(c, "cashback.reversed", `${v.id}:buyer`, v.user_id, { brand: v.name, paise: v.cashback_paise, points: v.reward === "points" });
    if (v.sharer_paise) await emit(c, "cashback.reversed", `${v.id}:sharer`, v.sharer_id, { brand: v.name, paise: v.sharer_paise });
    await dropReview(c, brandId, v.user_id);
    return { id: v.id, status: "reversed" };
  };
  return how.c ? run(how.c) : tx(run);
}

/**
 * Our team sided with the shopper about an order a chat seller got wrong. The same order is put right at the rate it had,
 * so nobody loses a drop price and it can't count twice. `ref` is the dispute. Call with the visit locked.
 */
export async function correctOrder(c: PoolClient, id: string, amountPaise: number, ref: string) {
  const [at] = await q(c, "select brand_id, external_id from conversions where id = $1", [id]);
  await lockOrder(c, at.brand_id, at.external_id);
  const [v] = await q(c, "select v.*, b.name, b.owner_id, k.sharer_bps, k.platform_bps, k.order_cap_paise, k.min_order_paise, k.flat_paise from conversions v join brands b on b.id = v.brand_id join clicks k on k.id = v.click_id where v.id = $1 for update of v", [id]);
  if (v.status === "confirmed") throw conflict("already_confirmed", "The return window has closed and the cashback was released.");
  if ((await q(c, "select 1 from conversions where click_id = $1 and id <> $2 and status <> 'reversed'", [v.click_id, id])).length) throw conflict("entered_again", "The seller has entered this order again, so approving it would pay twice. Decline it and tell the shopper.");
  const s = splitOrder(amountPaise, termsOf(v, !!v.claim_id));
  const had = v.status === "reversed" ? { cashback: 0, sharer: 0, platform: 0 } : { cashback: v.cashback_paise, sharer: v.sharer_paise, platform: v.platform_paise };
  const more = { cashback: s.cashback - had.cashback, sharer: s.sharer - had.sharer, platform: s.platform - had.platform }, cost = more.cashback + more.sharer + more.platform;
  await c.query("update conversions set status = 'pending', amount_paise = $2, refunded_paise = 0, cashback_paise = $3, sharer_paise = $4, platform_paise = $5, checked_at = now(), confirm_at = greatest(confirm_at, now()) where id = $1", [id, amountPaise, s.cashback, s.sharer, s.platform]);
  await post(c, `correct:${ref}`, [{ kind: "brand_funds", owner: v.brand_id, amount: -cost }, { kind: "user_pending", owner: v.user_id, amount: more.cashback }, { kind: "user_pending", owner: v.sharer_id, amount: more.sharer }, { kind: "platform_pending", amount: more.platform }]);
  await c.query("update offers set spent_paise = spent_paise + $2 where id = $1", [v.offer_id, cost]);
  await emit(c, "order.corrected", ref, v.user_id, { brand: v.name, paise: s.cashback, code: v.external_id, seller: false });
  await emit(c, "order.corrected", `${ref}:seller`, v.owner_id, { brand: v.name, paise: amountPaise, code: v.external_id, seller: true });
}

/** Online top-ups that could still be taken back by the bank. `b` is SQL for the brand's id. */
export const FRESH = (b: string) => `(select coalesce(sum(t.amount_paise - t.returned_paise), 0) from topups t where t.brand_id = ${b} and t.status = 'paid' and t.paid_at > now() - make_interval(days => ${config.TOPUP_HOLD_DAYS}))`;
/** Releases cashback whose return window has passed. Many workers can run this at once. */
export async function confirmDue(limit = 200): Promise<number> {
  return tx(async (c) => {
    // A brand that is in debt must top up before its cashback is released: we never pay out money we haven't received.
    // A new online payment can still be disputed, so until it has settled, only older money is released. A suspended brand waits for our team.
    const due = await q(c, `
      select v.*, b.name from conversions v join brands b on b.id = v.brand_id join accounts a on a.kind = 'brand_funds' and a.owner_id = v.brand_id
      where v.status = 'pending' and v.confirm_at <= now() and a.balance_paise >= ${FRESH("v.brand_id")} and b.status <> 'suspended'
        and not exists (select 1 from missing_orders m where m.conversion_id = v.id and m.status = 'escalated') -- our team is still looking
        and not exists (select 1 from orders o where o.click_id = v.click_id and o.hand_later and o.handover <> 'done') -- paid for, but the customer doesn't have it yet
      order by v.confirm_at limit $1 for update of v skip locked`, [limit]);
    // Concurrent batches can't deadlock if each takes everything it needs up front, in one order: new wallets, then all wallets.
    // This must come after picking the orders. One that came due in between would have its wallet made or locked too late.
    const owners = [...new Set(due.flatMap((v) => [v.user_id, v.sharer_id]).filter(Boolean))];
    const fresh = [...new Set(due.flatMap((v) => [v.user_id && `${readyIn(v.reward)} ${v.user_id}`, v.sharer_id && `user_available ${v.sharer_id}`]).filter(Boolean))].map((s) => s.split(" "));
    await c.query("insert into accounts (kind, owner_id) select k, o from unnest($1::text[], $2::uuid[]) x(k, o) where not exists (select 1 from accounts a where a.kind = k and a.owner_id = o) order by k, o on conflict do nothing", [fresh.map((f) => f[0]), fresh.map((f) => f[1])]);
    await c.query("select 1 from accounts where owner_id = any($1::uuid[]) and kind in ('user_pending','user_available','points_pending','points_available') order by kind, owner_id for update", [owners]);
    for (const v of due) {
      await post(c, `confirm:${v.id}`, [
        { kind: waitingIn(v.reward), owner: v.user_id, amount: -v.cashback_paise },
        { kind: readyIn(v.reward), owner: v.user_id, amount: v.cashback_paise },
        { kind: "user_pending", owner: v.sharer_id, amount: -v.sharer_paise },
        { kind: "user_available", owner: v.sharer_id, amount: v.sharer_paise },
        { kind: "platform_pending", amount: -v.platform_paise },
        { kind: "platform_revenue", amount: v.platform_paise },
      ]);
      if (v.cashback_paise) await emit(c, "cashback.unlocked", `${v.id}:buyer`, v.user_id, { brand: v.name, paise: v.cashback_paise, points: v.reward === "points" });
      if (v.sharer_paise) await emit(c, "cashback.unlocked", `${v.id}:sharer`, v.sharer_id, { brand: v.name, paise: v.sharer_paise });
    }
    await c.query("update conversions set status = 'confirmed' where id = any($1::uuid[])", [due.map((v) => v.id)]);
    return due.length;
  });
}

export async function requestPayout(userId: string, key: string, amount: number, upi: string) {
  if (amount < config.minPayoutPaise) throw bad("too_small", `The minimum withdrawal is ₹${config.minPayoutPaise / 100}.`);
  return tx(async (c) => {
    const [p] = await q(c, `insert into payouts (user_id, idempotency_key, amount_paise, upi) values ($1,$2,$3,$4)
      on conflict (user_id, idempotency_key) do nothing returning id`, [userId, key, amount, upi]);
    if (!p) {
      const [old] = await q(c, "select id, amount_paise, upi from payouts where user_id = $1 and idempotency_key = $2", [userId, key]);
      if (old.amount_paise !== amount || old.upi !== upi) throw conflict("key_reused", "That request was already used for a different withdrawal.");
      return { id: old.id as string };
    }
    const [a] = await q(c, "select balance_paise b from accounts where kind = 'user_available' and owner_id = $1 for update", [userId]);
    if ((a?.b ?? 0) < amount) throw bad("insufficient", "That's more than you have available.");
    await post(c, `payout:${p.id}`, [{ kind: "user_available", owner: userId, amount: -amount }, { kind: "payout_clearing", amount }]);
    const flags = await payoutFlags(c, userId, p.id, amount, upi);
    await c.query("update payouts set flags = $2, stage = $3 where id = $1", [p.id, flags, payoutsOn && !flags.length ? "queued" : "review"]);
    return { id: p.id as string };
  });
}

/** Call with the withdrawal locked and still 'requested'. */
export async function settle(c: PoolClient, p: any, status: "paid" | "failed", reference: string, by: "team" | "provider") {
  await c.query("update payouts set status = $2, reference = $3, settled_at = now(), settled_by = $4 where id = $1", [p.id, status, reference, by]);
  await post(c, `settle:${p.id}`, [{ kind: "payout_clearing", amount: -p.amount_paise },
    status === "paid" ? { kind: "external", amount: p.amount_paise } : { kind: "user_available", owner: p.user_id, amount: p.amount_paise }]);
  await emit(c, status === "paid" ? "payout.paid" : "payout.failed", p.id, p.user_id, { paise: p.amount_paise, upi: p.upi });
  await c.query("update alerts set resolved_at = now() where key = $1 and resolved_at is null", [`payout:${p.id}`]);
}
export const settlePayout = (id: string, status: "paid" | "failed" | "send", reference: string, actorId: string) => tx((c) => settlePayoutIn(c, id, status, reference, actorId));
export async function settlePayoutIn(c: PoolClient, id: string, status: "paid" | "failed" | "send", reference: string, actorId: string) {
  const [p] = await q(c, "select * from payouts where id = $1 for update", [id]);
  if (!p) throw notFound();
  if (p.status !== "requested") throw conflict("settled", "This withdrawal was already settled.");
  // Paying by hand something that is already on its way would pay it twice.
  if (p.stage === "queued" || p.stage === "sent") throw conflict("sending", "This one is already being sent automatically.");
  if (status === "send") {
    if (!payoutsOn) throw conflict("not_set_up", "Automatic withdrawals aren’t set up yet.");
    if (p.stage !== "review") throw conflict("stuck", "This one was already tried. Look it up at Razorpay, then record what happened.");
    await c.query("update payouts set stage = 'queued', next_at = now() where id = $1", [id]);
  } else await settle(c, p, status, reference, "team");
  await c.query("insert into audit_log (actor_id, action, target, data) values ($1,$2,$3,$4)", [actorId, `payout.${status}`, id, { reference }]);
}

/** Swaps points for a gift card. A person buys it and enters its code, because no gift card supplier is connected. */
export async function requestGift(userId: string, key: string, amount: number, shop: (typeof GIFT_CARDS)[number]) {
  if (amount < GIFT_STEP || amount % GIFT_STEP) throw bad("amount", `Gift cards come in steps of ${points(GIFT_STEP)}.`);
  return tx(async (c) => {
    const [g] = await q(c, "insert into gift_cards (user_id, idempotency_key, shop, amount_paise) values ($1,$2,$3,$4) on conflict (user_id, idempotency_key) do nothing returning id", [userId, key, shop, amount]);
    if (!g) {
      const [old] = await q(c, "select id, amount_paise, shop from gift_cards where user_id = $1 and idempotency_key = $2", [userId, key]);
      if (old.amount_paise !== amount || old.shop !== shop) throw conflict("key_reused", "That request was already used for a different gift card.");
      return { id: old.id as string };
    }
    const [a] = await q(c, "select balance_paise b from accounts where kind = 'points_available' and owner_id = $1 for update", [userId]);
    if ((a?.b ?? 0) < amount) throw bad("insufficient", "That’s more points than you have.");
    await post(c, `gift:${g.id}`, [{ kind: "points_available", owner: userId, amount: -amount }, { kind: "gift_clearing", amount }]);
    return { id: g.id as string };
  });
}
/** The team sends the card's code, or gives the points back. */
export async function settleGift(id: string, r: { status: "sent"; code: string } | { status: "failed"; note: string }, actorId: string) {
  return tx(async (c) => {
    const [g] = await q(c, "select * from gift_cards where id = $1 for update", [id]);
    if (!g) throw notFound();
    if (g.status !== "requested") throw conflict("settled", "This gift card was already dealt with.");
    const sent = r.status === "sent";
    await c.query("update gift_cards set status = $2, code_enc = $3, note = $4, settled_at = now() where id = $1", [id, r.status, sent ? seal(r.code) : null, sent ? null : r.note]);
    await post(c, `gift-settle:${id}`, [{ kind: "gift_clearing", amount: -g.amount_paise }, sent ? { kind: "external", amount: g.amount_paise } : { kind: "points_available", owner: g.user_id, amount: g.amount_paise }]);
    // The code itself never goes in a message or the activity list.
    if (sent) await emit(c, "gift.sent", id, g.user_id, { shop: g.shop, paise: g.amount_paise }); else await emit(c, "gift.failed", id, g.user_id, { shop: g.shop, paise: g.amount_paise, why: r.note });
    await c.query("insert into audit_log (actor_id, action, target, data) values ($1,$2,$3,$4)", [actorId, `gift.${r.status}`, id, sent ? {} : { reason: r.note }]);
  });
}
export async function giftCode(userId: string, id: string) {
  const [g] = await q(pool, "select code_enc from gift_cards where id = $1 and user_id = $2 and status = 'sent'", [id, userId]);
  if (!g?.code_enc) throw notFound("That gift card isn’t ready.");
  return unseal(g.code_enc);
}

export const fundBrand = (brandId: string, amount: number, reference: string, actorId: string) => tx((c) => fundBrandIn(c, brandId, amount, reference, actorId));
export async function fundBrandIn(c: PoolClient, brandId: string, amount: number, reference: string, actorId: string) {
  if (!(await q(c, "select 1 from brands where id = $1", [brandId])).length) throw notFound();
  const fresh = await post(c, `fund:${reference}`, [{ kind: "external", amount: -amount }, { kind: "brand_funds", owner: brandId, amount }]);
  if (!fresh) throw conflict("reference_used", "That bank reference was already credited.");
  await c.query("insert into audit_log (actor_id, action, target, data) values ($1,'brand.fund',$2,$3)", [actorId, brandId, { amount, reference }]);
}
