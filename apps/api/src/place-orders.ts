import type { PlaceOrder } from "@cashvapas/shared";
import { inr, splitOrder } from "@cashvapas/shared";
import type { PoolClient } from "pg";
import { pool, q, tx } from "./db";
import { bad, conflict, notFound } from "./errors";
import { emit } from "./events";
import { sha256, token } from "./crypto";
import { note, refIsFree } from "./order-log";
import { giveCode, lockVisit, OFFER_IS_OPEN, openVisit, recordOrder, refundOrder, reverseOrder, termsOf } from "./rewards";
import { did, WORKS_FOR } from "./team";

export const WAIT_HOURS = 2;
/** A seller who was offline can still say yes for this long. */
export const LATE_DAYS = 7;
/** Time for the seller to look at their phone before we let the customer complain. */
const PATIENCE_MINUTES = 10;
/** How long a seller's bill waits to be scanned. */
export const BILL_MINUTES = 15;
type Line = { productId: string; name: string; pricePaise: number; qty: number };
type Asked = { productId: string; qty: number }[];
/** Prices come from our records, never from the phone. `max` is the offer's chosen items, if it has any. */
async function priced(c: PoolClient, brandId: string, items: Asked): Promise<Line[]> {
  const rows = await q(c, "select id, name, price_paise from products where id = any($1::uuid[]) and brand_id = $2 and removed_at is null and hidden_at is null and state = 'published' and available and price_paise is not null and (starts_at is null or starts_at > now()) for share", [items.map((i) => i.productId), brandId]), by = new Map(rows.map((r) => [r.id, r]));
  return items.map((i) => { const p = by.get(i.productId); if (!p) throw conflict("item_gone", "Something you picked isn’t on sale any more. Check your list and try again."); return { productId: i.productId, name: p.name, pricePaise: p.price_paise, qty: i.qty }; });
}
const total = (l: Line[]) => l.reduce((n, x) => n + x.pricePaise * x.qty, 0);
/** The offer's own rules about what it covers. */
function covers(o: { min_order_paise: number; product_ids: string[] }, amountPaise: number, lines: Line[]) {
  if (amountPaise < o.min_order_paise) throw bad("amountPaise", `This offer starts at ${inr(o.min_order_paise)}. Your bill is ${inr(amountPaise)}.`);
  if (o.product_ids.length && !lines.length) throw bad("items", "This offer is only for some items. Pick what you’re buying.");
  const other = o.product_ids.length ? lines.find((l) => !o.product_ids.includes(l.productId)) : undefined;
  if (other) throw bad("items", `This offer doesn’t cover ${other.name}. Take it off this bill and pay for it separately.`);
}

/** One order, locked. The visit comes first, like everywhere else that touches an order. */
async function take(c: PoolClient, id: string, who: { brand: string } | { user: string }) {
  const mine = "brand" in who ? "brand_id = $2" : "user_id = $2", key = "brand" in who ? who.brand : who.user;
  const [at] = await q(c, `select click_id from orders where id = $1 and ${mine}`, [id, key]);
  if (!at) throw notFound("We can’t find that order.");
  await lockVisit(c, at.click_id);
  await c.query("select 1 from missing_orders where click_id = $1 order by id for update", [at.click_id]);
  const [o] = await q(c, `select o.*, b.name brand, k.code, o.created_at < now() - make_interval(days => $2) as late,
      (select m.status from missing_orders m where m.click_id = o.click_id order by m.created_at desc limit 1) report
    from orders o join brands b on b.id = o.brand_id join clicks k on k.id = o.click_id where o.id = $1 for update of o`, [id, LATE_DAYS]);
  const [v] = await q(c, "select id, external_id, status, amount_paise, refunded_paise, checked_at from conversions where click_id = $1 order by created_at desc limit 1", [o.click_id]);
  return { ...o, sale: v ?? null, asking: ["open", "escalated"].includes(o.report) };
}
const TEAM_IS_ON_IT = () => conflict("reported", "This order is being checked. We’ll tell you what we decide.");

/** The customer typed in their bill. Nothing is earned until the seller says they have the money. */
export async function placeOrder(user: { id: string; isMember: boolean }, placeCode: string, i: { offerId: string; amountPaise: number; key: string; ref?: string; items?: Asked; version?: number }): Promise<{ id: string }> {
  return tx(async (c) => {
    await c.query("select pg_advisory_xact_lock(hashtextextended($1, 11))", [user.id]);
    const [old] = await q(c, "select o.id, o.amount_paise, p.code from orders o left join places p on p.id = o.place_id where o.user_id = $1 and o.key = $2", [user.id, i.key]);
    if (old) {
      if (old.amount_paise !== i.amountPaise || old.code !== placeCode) throw conflict("key_reused", "That request was already used for a different order.");
      return { id: old.id };
    }
    const [p] = await q(c, `select p.id, p.brand_id, b.bill_by, b.owner_id, b.name, ${WORKS_FOR("b.id", "$2::uuid")} works from places p join brands b on b.id = p.brand_id join offers o on o.brand_id = b.id and o.id = $3 where p.code = $1 and p.active and b.kind = 'startup'`, [placeCode, user.id, i.offerId]);
    if (!p) throw notFound("This offer has ended, or this code isn’t in use any more.");
    if (p.bill_by === "items" && !i.items?.length) throw bad("items", `Pick what you bought. ${p.name} doesn’t take typed amounts.`);
    const lines = i.items?.length ? await priced(c, p.brand_id, i.items) : [];
    // They agreed to a total on their screen. If a price moved since, they should see the new one first.
    if (lines.length && total(lines) !== i.amountPaise) throw conflict("price_changed", `A price just changed. It now comes to ${inr(total(lines))}.`);
    return place(c, user, p, { ...i, lines, placeId: p.id, startedBy: null });
  });
}
type Seller = { brand_id: string; owner_id: string | null; name: string; works: boolean };
/** Every in-person order starts here, whoever typed it in. The customer is signed in and has said yes to this amount and these terms. */
async function place(c: PoolClient, user: { id: string; isMember: boolean }, p: Seller, i: { offerId: string; amountPaise: number; key: string; ref?: string; version?: number; lines: Line[]; placeId: string | null; startedBy: string | null }): Promise<{ id: string }> {
    if (p.owner_id === user.id || p.works) throw conflict("own_brand", `You sell for ${p.name}, so you can’t earn cashback there.`);
    for (const gone of await q(c, "update orders set status = 'expired' where brand_id = $1 and user_id = $2 and status = 'waiting' and expires_at <= now() returning id", [p.brand_id, user.id])) await note(c, gone.id, null, "expired");
    const [w] = await q(c, "select id from orders where brand_id = $1 and user_id = $2 and status = 'waiting'", [p.brand_id, user.id]);
    if (w) throw conflict("waiting", `You already have an order waiting at ${p.name}. Finish or cancel it first.`);
    const { o: offer, id: clickId } = await openVisit(c, i.offerId, user, i.ref, { inPerson: true });
    if (i.version !== undefined && i.version !== offer.version) throw conflict("terms_changed", "This offer just changed. Look at the new terms, then try again.");
    covers(offer, i.amountPaise, i.lines);
    // Bills already waiting here will need the startup's money too. One at a time, so two people can't both be promised the last of it.
    await c.query("select pg_advisory_xact_lock(hashtextextended($1, 37))", [p.brand_id]);
    const [k] = await q(c, "select user_bps + sharer_bps + platform_bps bps, order_cap_paise cap from clicks where id = $1", [clickId]), need = Math.floor((Math.min(i.amountPaise, k.cap) * k.bps) / 10_000);
    const [w2] = await q(c, "select coalesce(sum(least(o.amount_paise, k.order_cap_paise) * (k.user_bps + k.sharer_bps + k.platform_bps) / 10000), 0)::bigint n from orders o join clicks k on k.id = o.click_id where o.brand_id = $1 and o.status = 'waiting' and o.expires_at > now()", [p.brand_id]);
    if (need > offer.room - w2.n) throw conflict("no_room", `${p.name} can’t cover cashback on another order right now. Try again in a few minutes, or pay as usual without it.`);
    const code = await giveCode(c, clickId);
    const [o] = await q(c, "insert into orders (brand_id, place_id, user_id, click_id, key, amount_paise, expires_at, started_by) values ($1,$2,$3,$4,$5,$6, now() + make_interval(hours => $7), $8) returning id", [p.brand_id, i.placeId, user.id, clickId, i.key, i.amountPaise, WAIT_HOURS, i.startedBy]);
    for (const l of i.lines) await c.query("insert into order_items (order_id, product_id, name, price_paise, qty) values ($1,$2,$3,$4,$5)", [o.id, l.productId, l.name, l.pricePaise, l.qty]);
    if (i.startedBy) await note(c, o.id, i.startedBy, "started", { amountPaise: i.amountPaise });
    await note(c, o.id, user.id, "placed", { amountPaise: i.amountPaise });
    // Whoever is at the stall needs to see it, not only the owner.
    for (const s of await q(c, "select owner_id id from brands where id = $1 and owner_id is not null union select user_id from brand_members where brand_id = $1 and user_id is not null", [p.brand_id]))
      await emit(c, "order.placed", `${o.id}:${s.id}`, s.id, { brand: p.name, paise: i.amountPaise, code });
    return { id: o.id };
}
/** "I've paid." It helps the seller look the payment up. It never earns anything by itself. */
export async function claimPaid(userId: string, id: string, p: { method: "cash" | "upi"; paymentRef?: string }) {
  try {
    await tx(async (c) => {
      const o = await take(c, id, { user: userId }), ref = p.method === "upi" ? p.paymentRef ?? null : null;
      if (o.sale) return;
      if (!["waiting", "expired"].includes(o.status)) throw conflict("closed", "This order is closed.");
      if (o.asking) throw TEAM_IS_ON_IT();
      if (o.payment === "claimed" && o.method === p.method && o.payment_ref === ref) return;
      await c.query("update orders set payment = 'claimed', method = $2, payment_ref = $3 where id = $1", [id, p.method, ref]);
      await note(c, id, userId, "paid", { method: p.method });
    });
  } catch (e: any) { if (e.code === "23505") throw conflict("ref_used", "That payment reference is already on another order."); throw e; }
}
export async function cancelOrder(userId: string, id: string) {
  await tx(async (c) => {
    const o = await take(c, id, { user: userId });
    if (o.status === "cancelled") return;
    if (o.sale) throw conflict("accepted", "The seller already confirmed this order. Ask them to mark it returned.");
    if (o.asking) throw TEAM_IS_ON_IT();
    if (!["waiting", "expired"].includes(o.status)) throw conflict("closed", "This order is closed.");
    await c.query("update orders set status = 'cancelled', payment = 'none', offered_paise = null, offered_by = null, decided_at = now() where id = $1", [id]);
    await note(c, id, userId, "cancelled");
  });
}
/** The one place an in-person order becomes a sale. At a counter, one yes means accepted, paid and handed over. */
async function accept(c: PoolClient, o: any, amountPaise: number, seller: string, later = false) {
  await refIsFree(c, o.id);
  const r = await recordOrder(o.brand_id, { clickId: o.click_id, orderId: o.code, amountPaise }, { source: "place", asOf: o.created_at, c });
  await c.query("update orders set status = 'accepted', payment = 'received', handover = case when $3 then 'none' else 'done' end, hand_later = $3, amount_paise = $2, offered_paise = null, offered_by = null, reason = null, decided_at = now() where id = $1", [o.id, amountPaise, later]);
  if (!later) await c.query("update order_items set handed = qty where order_id = $1", [o.id]);
  await did(c, o.brand_id, seller, "sale.added", r.id);
}
/** The seller has the money. If they got a different amount, the customer has to agree first. */
export async function confirmOrder(brandId: string, seller: string, id: string, amountPaise: number, later = false): Promise<{ status: "accepted" | "asked" }> {
  return tx(async (c) => {
    const o = await take(c, id, { brand: brandId });
    if (o.user_id === seller) throw conflict("own_code", "That’s your own order. Ask someone else on your team to confirm it.");
    if (o.sale) {
      if (o.sale.status === "reversed") throw conflict("returned", "This order was marked as returned. Ask your customer to make a new one.");
      if (o.sale.amount_paise !== amountPaise) throw conflict("order_mismatch", `This order is already confirmed for ${inr(o.sale.amount_paise)}.`);
      return { status: "accepted" };
    }
    if (o.status === "cancelled") throw conflict("cancelled", "Your customer cancelled this order. Ask them to make a new one.");
    if (o.report === "closed") throw conflict("checked", "Our team has already checked this order, so it can’t be confirmed.");
    if (o.late && !o.asking) throw bad("too_late", `Orders can be confirmed for ${LATE_DAYS} days. This one is older.`);
    if (amountPaise !== o.amount_paise) {
      if (o.asking) throw conflict("amount_differs", `Your customer says they paid ${inr(o.amount_paise)}. If that’s wrong, answer No to their report and say why.`);
      if (o.status === "declined") throw conflict("declined", "You declined this order. Ask your customer to make a new one.");
      if (o.offered_paise !== amountPaise) {
        await c.query("update orders set offered_paise = $2, offered_by = $3 where id = $1", [id, amountPaise, seller]);
        await note(c, id, seller, "amount", { amountPaise });
        await emit(c, "order.amount", `${id}:${amountPaise}`, o.user_id, { brand: o.brand, paise: amountPaise, said: o.amount_paise, id });
      }
      return { status: "asked" };
    }
    await accept(c, o, amountPaise, seller, later);
    await note(c, id, seller, "confirmed", { amountPaise, ...(later ? { later } : {}) });
    return { status: "accepted" };
  });
}
/** The customer agrees with the seller's amount. `amountPaise` is what they saw, in case the seller just changed it again. */
export async function agreeAmount(userId: string, id: string, amountPaise: number) {
  await tx(async (c) => {
    const o = await take(c, id, { user: userId });
    if (o.sale?.status !== "reversed" && o.sale?.amount_paise === amountPaise) return;
    if (o.asking) throw TEAM_IS_ON_IT();
    if (o.sale || o.offered_paise !== amountPaise) throw conflict("amount_changed", "The amount just changed. Check it and try again.");
    if (o.late) throw bad("too_late", "This order is too old. Report it and we’ll look at it.");
    await accept(c, o, amountPaise, o.offered_by);
    await note(c, id, userId, "agreed", { amountPaise });
  });
}
export async function declineOrder(brandId: string, seller: string, id: string, reason: string) {
  await tx(async (c) => {
    const o = await take(c, id, { brand: brandId });
    if (o.status === "declined") return;
    if (o.sale) throw conflict("accepted", "You already confirmed this order. Mark it as returned instead.");
    if (o.asking) throw conflict("reported", "Your customer reported this order. Answer their report instead.");
    if (o.status === "cancelled") throw conflict("cancelled", "Your customer already cancelled this order.");
    await c.query("update orders set status = 'declined', reason = $2, offered_paise = null, offered_by = null, decided_at = now() where id = $1", [id, reason]);
    await note(c, id, seller, "declined", { reason });
    await emit(c, "order.declined", id, o.user_id, { brand: o.brand, why: reason, id });
  });
}
/** Money first, goods later: the seller hands over all of it, or some of each item. `handed` is the number the customer has so far, so a repeat changes nothing. */
export async function handOver(brandId: string, seller: string, id: string, items?: { id: number; handed: number }[]): Promise<{ handover: string }> {
  return tx(async (c) => {
    const o = await take(c, id, { brand: brandId });
    if (o.user_id === seller) throw conflict("own_code", "That’s your own order. Ask someone else on your team.");
    if (!o.sale || o.sale.status === "reversed") throw conflict("not_accepted", "Confirm the payment first.");
    if (o.handover === "done" || !o.hand_later) return { handover: "done" };
    const rows = await q(c, "select id, name, qty, handed from order_items where order_id = $1 order by id for update", [id]);
    if (items) for (const x of items) {
      const r = rows.find((y) => y.id === x.id);
      if (!r) throw notFound("That item isn’t on this order.");
      if (x.handed > r.qty) throw bad("items", `They only bought ${r.qty} of ${r.name}.`);
      r.now = Math.max(r.handed, x.handed);
    } else for (const r of rows) r.now = r.qty;
    const done = rows.every((r) => (r.now ?? r.handed) === r.qty), handover = done ? "done" : rows.some((r) => (r.now ?? r.handed) > 0) ? "part" : "none";
    if (handover === o.handover && rows.every((r) => (r.now ?? r.handed) === r.handed)) return { handover };
    for (const r of rows) if (r.now !== undefined && r.now !== r.handed) await c.query("update order_items set handed = $2 where id = $1", [r.id, r.now]);
    await c.query("update orders set handover = $2 where id = $1", [id, handover]);
    await note(c, id, seller, "handed", { handover, items: rows.filter((r) => r.now > r.handed).map((r) => ({ name: r.name, qty: r.now - r.handed })) });
    await did(c, brandId, seller, "sale.handed", o.sale.id);
    await emit(c, "order.handed", `${id}:${handover}:${rows.reduce((n, r) => n + (r.now ?? r.handed), 0)}`, o.user_id, { brand: o.brand, part: !done, id });
    return { handover };
  });
}
/** The customer has it, even if the seller forgot to say so. Their cashback stops waiting for the handover. */
export async function gotIt(userId: string, id: string) {
  await tx(async (c) => {
    const o = await take(c, id, { user: userId });
    if (!o.sale || o.sale.status === "reversed") throw conflict("not_accepted", "The seller hasn’t confirmed this order yet.");
    if (o.handover === "done" || !o.hand_later) return;
    await c.query("update order_items set handed = qty where order_id = $1", [id]);
    await c.query("update orders set handover = 'done' where id = $1", [id]);
    await note(c, id, userId, "got");
  });
}

// ---------- Sales a seller starts ----------
/** The seller types the sale in and shows a code. Nothing exists for the customer until they say yes on their own phone. */
export async function startBill(brandId: string, seller: string, i: { offerId: string; amountPaise?: number; items?: Asked }): Promise<{ id: string; token: string; expiresAt: Date }> {
  return tx(async (c) => {
    const [o] = await q(c, `select o.min_order_paise, o.product_ids from offers o join brands b on b.id = o.brand_id left join accounts a on a.kind = 'brand_funds' and a.owner_id = b.id where o.id = $1 and b.id = $2 and ${OFFER_IS_OPEN}`, [i.offerId, brandId]);
    if (!o) throw conflict("closed", "That offer isn’t open right now, so there’s no cashback to give. Take the payment as usual.");
    const lines = i.items?.length ? await priced(c, brandId, i.items) : [], amountPaise = lines.length ? total(lines) : i.amountPaise;
    if (!amountPaise) throw bad("amountPaise", "Enter the amount, or pick the items.");
    if (amountPaise > 1_00_000_00) throw bad("amountPaise", "A sale here can be up to ₹1,00,000.");
    covers(o as any, amountPaise, lines);
    const secret = token(24), [b] = await q(c, "insert into bills (brand_id, offer_id, made_by, amount_paise, items, token_hash, expires_at) values ($1,$2,$3,$4,$5,$6, now() + make_interval(mins => $7)) returning id, expires_at", [brandId, i.offerId, seller, amountPaise, JSON.stringify(lines), sha256(secret), BILL_MINUTES]);
    await did(c, brandId, seller, "sale.started", b.id, { amountPaise });
    return { id: b.id, token: secret, expiresAt: b.expires_at };
  });
}
export async function dropBill(brandId: string, id: string) {
  const r = await pool.query("update bills set status = 'cancelled' where id = $1 and brand_id = $2 and status = 'open'", [id, brandId]);
  if (!r.rowCount && !(await q(pool, "select 1 from bills where id = $1 and brand_id = $2 and status = 'cancelled'", [id, brandId])).length) throw conflict("used", "Your customer has already said yes to this one. Find it under Orders.");
}
const GONE = () => notFound("This code has run out. Ask the seller to show you a new one.");
/** The customer, signed in on their own phone, says yes. Works once. The seller still has to confirm the money, like any other order. */
export async function approveBill(user: { id: string; isMember: boolean }, secret: string, i: { version: number; ref?: string }): Promise<{ id: string }> {
  return tx(async (c) => {
    await c.query("select pg_advisory_xact_lock(hashtextextended($1, 11))", [user.id]);
    const [b] = await q(c, `select x.*, x.expires_at > now() fresh, b.owner_id, b.name, ${WORKS_FOR("b.id", "$2::uuid")} works, o.user_id taken_by from bills x join brands b on b.id = x.brand_id left join orders o on o.id = x.order_id where x.token_hash = $1 for update of x`, [sha256(secret), user.id]);
    if (b?.status === "approved" && b.taken_by === user.id) return { id: b.order_id };
    if (b?.status === "approved") throw conflict("used", "Someone has already used this code. Ask the seller to make a new one for you.");
    if (!b || b.status !== "open" || !b.fresh) throw GONE();
    const made = await place(c, user, b as any, { offerId: b.offer_id, amountPaise: b.amount_paise, key: b.id, ref: i.ref, version: i.version, lines: b.items, placeId: null, startedBy: b.made_by });
    await c.query("update bills set status = 'approved', order_id = $2 where id = $1", [b.id, made.id]);
    return made;
  });
}
export async function billBehind(secret: string) {
  const [b] = await q(pool, "select x.*, x.expires_at > now() fresh, o.user_id taken_by from bills x left join orders o on o.id = x.order_id where x.token_hash = $1", [sha256(secret)]);
  if (!b || b.status === "cancelled" || (b.status === "open" && !b.fresh)) throw GONE();
  return b;
}
/** All of it came back, or part of the money. `key` makes a repeated tap count once. */
export async function returnOrder(brandId: string, seller: string, id: string, r: { key: string; amountPaise?: number }): Promise<{ status: string }> {
  return tx(async (c) => {
    const o = await take(c, id, { brand: brandId }), v = o.sale;
    if (!v) throw conflict("not_accepted", "You haven’t confirmed this order, so there’s nothing to return.");
    if (v.status === "reversed") return { status: "reversed" };
    if (r.amountPaise === undefined) {
      await reverseOrder(brandId, v.external_id, { c });
      await note(c, id, seller, "returned"); await did(c, brandId, seller, "sale.returned", v.id);
      return { status: "reversed" };
    }
    const refundId = `place:${r.key}`;
    const [done] = await q(c, "select conversion_id, amount_paise from refunds where brand_id = $1 and refund_id = $2", [brandId, refundId]);
    if (done) {
      if (done.conversion_id !== v.id || done.amount_paise !== r.amountPaise) throw conflict("key_reused", "That request was already used for a different return.");
      return { status: v.status };
    }
    if (v.checked_at) throw conflict("checked", "Our team has checked this order, so it can’t be changed here. Write to us if something is wrong.");
    const left = v.amount_paise - v.refunded_paise;
    if (r.amountPaise > left) throw bad("amountPaise", `They only have ${inr(left)} left on this order.`);
    const { status } = await refundOrder(brandId, { orderId: v.external_id, refundId, amountPaise: r.amountPaise }, { c }), all = status === "reversed";
    await note(c, id, seller, all ? "returned" : "refunded", { amountPaise: r.amountPaise });
    if (all) await did(c, brandId, seller, "sale.returned", v.id);
    return { status };
  });
}
export async function expireOrders(limit = 200): Promise<number> {
  return tx(async (c) => {
    const rows = await q(c, "update orders set status = 'expired' where id in (select id from orders where status = 'waiting' and expires_at <= now() order by expires_at limit $1 for update skip locked) returning id", [limit]);
    for (const o of rows) await note(c, o.id, null, "expired");
    return rows.length;
  });
}

const LIST = `select o.*, o.expires_at <= now() and o.status = 'waiting' as timed_out, o.created_at < now() - make_interval(days => ${LATE_DAYS}) as late, o.created_at < now() - make_interval(mins => ${PATIENCE_MINUTES}) as patient, coalesce(p.name, 'Started by the seller') place, b.name brand, b.slug, k.code, k.reward, k.user_bps, k.sharer_bps, k.platform_bps, k.order_cap_paise, k.min_order_paise, k.flat_paise, k.hold_days,
    (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'pricePaise', i.price_paise, 'qty', i.qty, 'handed', i.handed) order by i.id), '[]') from order_items i where i.order_id = o.id) items,
    v.status sale, v.amount_paise sold, v.cashback_paise, v.sharer_paise, v.platform_paise, v.refunded_paise, v.confirm_at, m.status report, m.reason said, n.number,
    (select coalesce(u.email, u.phone, 'Deleted account') from order_events e join users u on u.id = e.actor_id where e.order_id = o.id and e.what in ('confirmed','amount') order by e.id desc limit 1) seller,
    v.id is null and exists (select 1 from conversions t where t.brand_id = o.brand_id and t.user_id = o.user_id and t.status <> 'reversed' and t.created_at > now() - interval '1 day' and t.amount_paise between o.amount_paise * 0.7 and o.amount_paise * 1.3) as alike
  from orders o left join places p on p.id = o.place_id join brands b on b.id = o.brand_id join clicks k on k.id = o.click_id
  left join lateral (select * from conversions where click_id = o.click_id order by created_at desc limit 1) v on true
  left join lateral (select status, reason from missing_orders where click_id = o.click_id order by created_at desc limit 1) m on true
  left join customers n on n.brand_id = o.brand_id and n.user_id = o.user_id`;
/** Order, payment, handover and cashback are told apart, and returns and checks are read from where they're decided. */
function shape(r: any): PlaceOrder {
  const checking = ["open", "escalated"].includes(r.report), back = r.sale === "reversed", s = r.sale ? { cashback: r.cashback_paise } : splitOrder(r.offered_paise ?? r.amount_paise, termsOf(r));
  const status = r.sale ? "accepted" : r.timed_out ? "expired" : r.status, open = !r.sale && ["waiting", "expired"].includes(status);
  return { id: r.id, code: r.code, place: r.place, amountPaise: r.sold ?? r.amount_paise, offeredPaise: r.offered_paise, status,
    payment: checking ? "checking" : back ? "returned" : r.sale ? "received" : r.payment, handover: back ? "returned" : r.sale && !r.hand_later ? "done" : r.handover, items: r.items, startedBySeller: !!r.started_by, refundedPaise: r.refunded_paise ?? 0,
    method: r.method, paymentRef: r.payment_ref, reason: r.said ?? r.reason, createdAt: r.created_at, expiresAt: r.expires_at,
    cashback: { status: r.sale ?? "none", paise: s.cashback, unlocksAt: r.sale ? r.confirm_at : null }, report: r.report ?? null,
    can: { confirm: open && !r.late || !r.sale && checking, cancel: open && !checking, agree: open && !checking && !r.late && r.offered_paise !== null, report: !r.sale && (r.report === "declined" || !r.report && status !== "cancelled" && (status !== "waiting" || r.offered_paise !== null || r.patient)), return: r.sale === "pending", hand: !!r.sale && !back && r.hand_later && r.handover !== "done" } };
}
export const myOrders = async (userId: string, id?: string) => (await q(pool, `${LIST} where o.user_id = $1 and ($2::uuid is null or o.id = $2) order by o.created_at desc limit 50`, [userId, id ?? null])).map((r) => ({ ...shape(r), brandName: r.brand as string, brandSlug: r.slug as string }));
/** Waiting ones first, oldest on top: that person is standing at the counter. */
export async function salesOrders(brandId: string, owner: boolean) {
  const rows = await q(pool, `${LIST} where o.brand_id = $1 order by (o.status = 'waiting' and o.expires_at > now()) desc, case when o.status = 'waiting' and o.expires_at > now() then o.created_at end, o.created_at desc limit 50`, [brandId]);
  return rows.map((r) => {
    const cost = r.sale === "reversed" ? 0 : r.sale ? r.cashback_paise + r.sharer_paise + r.platform_paise : splitOrder(r.offered_paise ?? r.amount_paise, termsOf(r)).cost;
    const { cashback: _, ...o } = shape(r);
    return { ...o, customer: r.number as number | null, similar: r.alike as boolean, costPaise: owner ? cost as number : null, by: owner ? r.seller as string | null : null };
  });
}
