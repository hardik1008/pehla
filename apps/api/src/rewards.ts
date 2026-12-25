import { splitOrder } from "@pehla/shared";
import { config } from "./config";
import { q, tx, pool } from "./db";
import { bad, conflict, notFound } from "./errors";
import { useClaim } from "./drops";
import { emit } from "./events";
import { balance, post } from "./ledger";

/** Shared by offers and drops. Expects aliases o (offers), b (brands), a (brand_funds account). */
export const OFFER_IS_OPEN = `o.status = 'live' and b.status = 'approved' and (o.ends_at is null or o.ends_at > now()) and o.spent_paise < o.budget_paise and coalesce(a.balance_paise, 0) > 0`;
const LOW_FUNDS = 500_00;
export async function resolveSharer(ref?: string): Promise<string | null> {
  return ref ? (await q(pool, "select id from users where ref_code = $1", [ref]))[0]?.id ?? null : null;
}
export function landingUrl(offer: { landing_url: string; coupon: string | null }, clickId: string) {
  const url = new URL(offer.landing_url);
  url.searchParams.set("pehla_click", clickId);
  if (offer.coupon) url.searchParams.set("coupon", offer.coupon);
  return url.toString();
}
type Who = { id: string; isMember: boolean } | null;

export async function createClick(offerId: string, user: Who, ref?: string): Promise<string> {
  const [o] = await q(pool, `
    select o.*, b.owner_id from offers o join brands b on b.id = o.brand_id
    left join accounts a on a.kind = 'brand_funds' and a.owner_id = b.id
    where o.id = $1 and ${OFFER_IS_OPEN}`, [offerId]);
  if (!o) throw notFound("This offer has ended.");
  const sharer = await resolveSharer(ref);
  // Founders can't earn on their own brand, and nobody earns by sharing with themselves.
  const sharerId = sharer && sharer !== user?.id && sharer !== o.owner_id ? sharer : null;
  const userBps = !user || user.id === o.owner_id ? 0 : user.isMember ? o.member_bps : o.public_bps;
  const [click] = await q(pool, `
    insert into clicks (offer_id, brand_id, user_id, sharer_id, user_bps, sharer_bps, platform_bps, order_cap_paise, hold_days)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
    [o.id, o.brand_id, user?.id ?? null, sharerId, userBps, sharerId ? o.sharer_bps : 0, o.platform_bps, o.order_cap_paise, o.hold_days]);
  return landingUrl(o, click.id);
}

/** A brand reports an order. Safe to retry: the same order id always returns the same conversion. */
export async function recordOrder(brandId: string, input: { clickId: string; orderId: string; amountPaise: number }) {
  return tx(async (c) => {
    const [k] = await q(c, `select *, created_at > now() - make_interval(days => $3) as fresh from clicks where id = $1 and brand_id = $2`,
      [input.clickId, brandId, config.attributionDays]);
    if (!k) throw notFound("Unknown click id for this brand.");
    const existing = async () => {
      const [old] = await q(c, "select id, status, amount_paise, click_id from conversions where brand_id = $1 and external_id = $2", [brandId, input.orderId]);
      if (old && (old.amount_paise !== input.amountPaise || old.click_id !== input.clickId)) throw conflict("order_mismatch", "This order id was already reported with different details.");
      return old && { id: old.id as string, status: old.status as string, duplicate: true };
    };
    let claimId: string | null = null, userBps = k.user_bps;
    if (k.claim_id && k.fresh) {
      // Locking the claim makes copies of the same order wait here, so a retry can't use up the place twice.
      await c.query("select 1 from claims where id = $1 for update", [k.claim_id]);
      const old = await existing();
      if (old) return old;
      if (await useClaim(c, k.claim_id)) claimId = k.claim_id; else userBps = k.base_user_bps;
    }
    const s = splitOrder(input.amountPaise, { userBps, sharerBps: k.sharer_bps, platformBps: k.platform_bps, orderCapPaise: k.order_cap_paise });
    const [v] = k.fresh ? await q(c, `
      insert into conversions (click_id, brand_id, offer_id, external_id, user_id, sharer_id, amount_paise, cashback_paise, sharer_paise, platform_paise, confirm_at, claim_id)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now() + make_interval(days => $11), $12) on conflict (brand_id, external_id) do nothing returning id, status, confirm_at`,
      [k.id, brandId, k.offer_id, input.orderId, k.user_id, k.sharer_id, input.amountPaise, s.cashback, s.sharer, s.platform, k.hold_days, claimId]) : [];
    if (!v) {
      const old = await existing();
      if (!old) throw bad("click_expired", `Clicks count for ${config.attributionDays} days. This one is older.`);
      return old;
    }
    await post(c, `order:${v.id}`, [
      { kind: "brand_funds", owner: brandId, amount: -s.cost },
      { kind: "user_pending", owner: k.user_id, amount: s.cashback },
      { kind: "user_pending", owner: k.sharer_id, amount: s.sharer },
      { kind: "platform_pending", amount: s.platform },
    ]);
    await c.query("update offers set spent_paise = spent_paise + $2 where id = $1", [k.offer_id, s.cost]);
    const [b] = await q(c, "select name, owner_id, (select count(*) from (select 1 from conversions where brand_id = $1 limit 2) x) n from brands where id = $1", [brandId]);
    const unlocks = v.confirm_at.toISOString(), left = await balance(c, "brand_funds", brandId);
    if (s.cashback) await emit(c, "cashback.tracked", `${v.id}:buyer`, k.user_id, { brand: b.name, paise: s.cashback, sharer: false, unlocks });
    if (s.sharer) await emit(c, "cashback.tracked", `${v.id}:sharer`, k.sharer_id, { brand: b.name, paise: s.sharer, sharer: true, unlocks });
    if (b.n === 1) await emit(c, "brand.first_order", brandId, b.owner_id, { brand: b.name, paise: input.amountPaise });
    if (left < LOW_FUNDS && left + s.cost >= LOW_FUNDS) await emit(c, "brand.low_funds", v.id, b.owner_id, { brand: b.name, paise: Math.max(0, left) });
    return { id: v.id as string, status: v.status as string, duplicate: false };
  });
}

export async function reverseOrder(brandId: string, orderId: string) {
  return tx(async (c) => {
    const [v] = await q(c, "select v.*, b.name from conversions v join brands b on b.id = v.brand_id where v.brand_id = $1 and v.external_id = $2 for update of v", [brandId, orderId]);
    if (!v) throw notFound("Unknown order id.");
    if (v.status === "reversed") return { id: v.id, status: "reversed" };
    if (v.status === "confirmed") throw conflict("already_confirmed", "The return window has closed and the cashback was released.");
    const cost = v.cashback_paise + v.sharer_paise + v.platform_paise;
    await c.query("update conversions set status = 'reversed' where id = $1", [v.id]);
    await post(c, `reverse:${v.id}`, [
      { kind: "user_pending", owner: v.user_id, amount: -v.cashback_paise },
      { kind: "user_pending", owner: v.sharer_id, amount: -v.sharer_paise },
      { kind: "platform_pending", amount: -v.platform_paise },
      { kind: "brand_funds", owner: brandId, amount: cost },
    ]);
    await c.query("update offers set spent_paise = spent_paise - $2 where id = $1", [v.offer_id, cost]);
    if (v.cashback_paise) await emit(c, "cashback.reversed", `${v.id}:buyer`, v.user_id, { brand: v.name, paise: v.cashback_paise });
    if (v.sharer_paise) await emit(c, "cashback.reversed", `${v.id}:sharer`, v.sharer_id, { brand: v.name, paise: v.sharer_paise });
    return { id: v.id, status: "reversed" };
  });
}

/** Releases cashback whose return window has passed. Many workers can run this at once. */
export async function confirmDue(limit = 200): Promise<number> {
  return tx(async (c) => {
    // A brand that is in debt must top up before its cashback is released: we never pay out money we haven't received.
    const due = await q(c, `
      select v.*, b.name from conversions v join brands b on b.id = v.brand_id join accounts a on a.kind = 'brand_funds' and a.owner_id = v.brand_id
      where v.status = 'pending' and v.confirm_at <= now() and a.balance_paise >= 0
      order by v.confirm_at limit $1 for update of v skip locked`, [limit]);
    // Lock every wallet up front in one order, so concurrent batches can't deadlock.
    const owners = [...new Set(due.flatMap((v) => [v.user_id, v.sharer_id]).filter(Boolean))];
    await c.query("select 1 from accounts where owner_id = any($1::uuid[]) and kind in ('user_pending','user_available') order by kind, owner_id for update", [owners]);
    for (const v of due) {
      await post(c, `confirm:${v.id}`, [
        { kind: "user_pending", owner: v.user_id, amount: -v.cashback_paise },
        { kind: "user_available", owner: v.user_id, amount: v.cashback_paise },
        { kind: "user_pending", owner: v.sharer_id, amount: -v.sharer_paise },
        { kind: "user_available", owner: v.sharer_id, amount: v.sharer_paise },
        { kind: "platform_pending", amount: -v.platform_paise },
        { kind: "platform_revenue", amount: v.platform_paise },
      ]);
      if (v.cashback_paise) await emit(c, "cashback.unlocked", `${v.id}:buyer`, v.user_id, { brand: v.name, paise: v.cashback_paise });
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
    return { id: p.id as string };
  });
}

export async function settlePayout(id: string, status: "paid" | "failed", reference: string, actorId: string) {
  return tx(async (c) => {
    const [p] = await q(c, "select * from payouts where id = $1 for update", [id]);
    if (!p) throw notFound();
    if (p.status !== "requested") throw conflict("settled", "This withdrawal was already settled.");
    await c.query("update payouts set status = $2, reference = $3, settled_at = now() where id = $1", [id, status, reference]);
    await post(c, `settle:${id}`, [{ kind: "payout_clearing", amount: -p.amount_paise },
      status === "paid" ? { kind: "external", amount: p.amount_paise } : { kind: "user_available", owner: p.user_id, amount: p.amount_paise }]);
    await emit(c, status === "paid" ? "payout.paid" : "payout.failed", id, p.user_id, { paise: p.amount_paise, upi: p.upi });
    await c.query("insert into audit_log (actor_id, action, target, data) values ($1,$2,$3,$4)", [actorId, `payout.${status}`, id, { reference }]);
  });
}

export async function fundBrand(brandId: string, amount: number, reference: string, actorId: string) {
  return tx(async (c) => {
    if (!(await q(c, "select 1 from brands where id = $1", [brandId])).length) throw notFound();
    const fresh = await post(c, `fund:${reference}`, [{ kind: "external", amount: -amount }, { kind: "brand_funds", owner: brandId, amount }]);
    if (!fresh) throw conflict("reference_used", "That bank reference was already credited.");
    await c.query("insert into audit_log (actor_id, action, target, data) values ($1,'brand.fund',$2,$3)", [actorId, brandId, { amount, reference }]);
  });
}
