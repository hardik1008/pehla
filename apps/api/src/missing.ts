import { inr } from "@pehla/shared";
import { config } from "./config";
import { pool, q, tx } from "./db";
import { bad, conflict, HttpError, notFound } from "./errors";
import { emit } from "./events";
import { lockVisit, recordOrder } from "./rewards";
export const ANSWER_HOURS = 72;
/** "I ordered, but nothing showed up." If the startup doesn't answer in time, the shopper wins. */
export async function reportMissing(userId: string, i: { clickId: string; orderRef?: string; amountPaise: number; paymentRef?: string }) {
  return tx(async (c) => {
    // One at a time per person, so the limits below can't be raced.
    await c.query("select pg_advisory_xact_lock(hashtextextended($1, 11))", [userId]);
    await lockVisit(c, i.clickId);
    // A chat has no order numbers. The code they gave the seller stands in for one, so it can only pay once.
    const [{ code } = { code: null }] = await q(c, "select code from clicks where id = $1 and user_id = $2", [i.clickId, userId]), orderRef: string | undefined = code ?? i.orderRef;
    const [k] = await q(c, `select k.*, b.name, b.owner_id, k.created_at > now() - make_interval(days => $3) fresh, exists (select 1 from conversions v where v.click_id = k.id and v.external_id = $4) tracked,
        -- The store may number it differently and leave delivery out of the price.
        exists (select 1 from conversions v where v.click_id = k.id and v.amount_paise between $5 * 0.7 and $5) same
      from clicks k join brands b on b.id = k.brand_id where k.id = $1 and k.user_id = $2 and not k.is_test`, [i.clickId, userId, config.attributionDays, orderRef ?? "", i.amountPaise]);
    if (!k) throw notFound("We can’t find that visit.");
    if (!k.fresh) throw bad("too_late", `You can report a missing order for ${config.attributionDays} days after you visit the store.`);
    if (!orderRef) throw bad("invalid", "Enter the order number.");
    if (code) {
      const [v] = await q(c, "select amount_paise, status from conversions where click_id = $1 order by created_at desc limit 1", [k.id]);
      if (v?.status === "reversed") throw conflict("returned", "The seller marked this order as returned. If that’s wrong, write to us from the Help page.");
      if (v && !k.same) throw conflict("amount_differs", `The seller already entered ${inr(v.amount_paise)} for this code. If that’s wrong, write to us from the Help page.`);
      if ((await q(c, "select 1 from missing_orders where click_id = $1 and status in ('declined','closed')", [k.id])).length) throw conflict("answered", "The seller has already answered this one. You can ask us to check it.");
    }
    if (k.tracked || k.same) throw conflict("tracked", "That order is already in your wallet.");
    if ((await q(c, "select 1 from conversions where brand_id = $1 and external_id = $2", [k.brand_id, orderRef])).length) throw conflict("used", "That order number has already earned cashback.");
    const [n] = await q(c, "select count(*) n from missing_orders where user_id = $1 and status in ('open','escalated')", [userId]);
    if (n.n >= 3) throw conflict("too_many", "You have three reports waiting. We’ll sort those out first.");
    try {
      // A partner store has nobody here to ask, so our team decides.
      const [m] = await q(c, `insert into missing_orders (user_id, brand_id, click_id, order_ref, amount_paise, status, decide_by, payment_ref) values ($1,$2,$3,$4,$5,$6, now() + make_interval(hours => $7), $8) returning id, decide_by`,
        [userId, k.brand_id, k.id, orderRef, i.amountPaise, k.owner_id ? "open" : "escalated", ANSWER_HOURS, i.paymentRef || null]);
      if (code) await emit(c, "order.claimed", m.id, k.owner_id, { brand: k.name, paise: i.amountPaise, code, id: m.id });
      else await emit(c, "missing.reported", m.id, k.owner_id, { brand: k.name, paise: i.amountPaise, order: orderRef });
      return { id: m.id as string, decideBy: m.decide_by as Date };
    } catch (e: any) { if (e.code === "23505") throw conflict("reported", "You’ve already reported this one."); throw e; }
  });
}
type By = { ownerOf: string } | { admin: string } | { auto: true };
export async function decideMissing(id: string, approve: boolean, reason: string | null, by: By) {
  await tx(async (c) => {
    const [at] = await q(c, "select click_id from missing_orders where id = $1", [id]);
    if (at) await lockVisit(c, at.click_id);
    const [m] = await q(c, "select m.*, b.name, k.code, k.created_at clicked from missing_orders m join brands b on b.id = m.brand_id join clicks k on k.id = m.click_id where m.id = $1 for update of m", [id]);
    if (!m || ("ownerOf" in by && by.ownerOf !== m.brand_id)) throw notFound();
    if (m.status !== ("admin" in by ? "escalated" : "open")) throw conflict("decided", "This one has already been decided.");
    if (approve) {
      // Judged by the day they reported it, not the day it was decided. A chat seller's yes is how they report an order.
      const r = await recordOrder(m.brand_id, { clickId: m.click_id, orderId: m.order_ref, amountPaise: m.amount_paise }, { source: m.code && "ownerOf" in by ? "manual" : "missing", asOf: m.created_at, c });
      await c.query("update missing_orders set status = 'approved', auto = $2, decided_at = now() where id = $1", [id, "auto" in by]);
      if (!r.duplicate) return; // "cashback tracked" already tells them
    } else {
      await c.query("update missing_orders set status = $2, reason = $3, decided_at = now() where id = $1", [id, "admin" in by ? "closed" : "declined", reason]);
      await emit(c, "missing.declined", `${id}:${"admin" in by}`, m.user_id, { brand: m.name, why: reason ?? "", final: "admin" in by });
    }
    if ("admin" in by) await c.query("insert into audit_log (actor_id, action, target) values ($1,$2,$3)", [by.admin, `missing.${approve ? "approved" : "closed"}`, id]);
  });
}
export async function escalateMissing(userId: string, id: string) {
  if (!(await pool.query("update missing_orders set status = 'escalated' where id = $1 and user_id = $2 and status = 'declined' and decided_at > now() - interval '30 days'", [id, userId])).rowCount) throw notFound("You can’t ask for another look at this one.");
}
/** A chat seller answers with a button on WhatsApp. Returns what to tell them, or null if it isn't theirs to answer. */
export async function answerByPhone(phone: string, id: string, yes: boolean): Promise<string | null> {
  const [m] = await q(pool, "select b.id from missing_orders m join brands b on b.id = m.brand_id join users u on u.id = b.owner_id where m.id = $1 and u.phone = $2 and u.blocked_at is null", [id, phone]);
  if (!m) return null;
  try { await decideMissing(id, yes, yes ? null : "The seller says they didn’t get this order.", { ownerOf: m.id }); } catch (e) { if (e instanceof HttpError) return e.message; throw e; }
  return yes ? "Thank you. The order is recorded and your customer can see their cashback." : "Thank you. We’ve told the customer. They can ask our team to check.";
}
/** Nobody else will tell us about a chat order, so the day after someone takes a code we ask them once. */
export async function askChatBuyers(limit = 100): Promise<number> {
  return tx(async (c) => {
    const due = await q(c, `select k.id, k.user_id, b.name from clicks k join brands b on b.id = k.brand_id
      where k.code is not null and not k.is_test and k.user_id is not null and k.user_bps > 0 and k.created_at between now() - interval '3 days' and now() - interval '20 hours'
        and not exists (select 1 from clicks n where n.user_id = k.user_id and n.brand_id = k.brand_id and n.code is not null and n.created_at > k.created_at)
        and not exists (select 1 from conversions v where v.click_id = k.id) and not exists (select 1 from missing_orders m where m.click_id = k.id)
        and not exists (select 1 from events e where e.dedupe_key = 'chat.ask:' || k.id) order by k.created_at limit $1`, [limit]);
    for (const k of due) await emit(c, "chat.ask", k.id, k.user_id, { brand: k.name });
    return due.length;
  });
}
/** Runs every minute. Someone who wins this way often gets a person looking at the next one, and so does a second order from one visit, or a chat order that looks like one the seller entered under another code. */
export async function settleOverdue(limit = 50): Promise<number> {
  const due = await q(pool, `select m.id, (select count(*) from missing_orders p where p.user_id = m.user_id and p.auto and p.created_at > now() - interval '90 days') wins, exists (select 1 from conversions v where v.click_id = m.click_id) or (k.code is not null and exists (select 1 from conversions v where v.brand_id = m.brand_id and v.user_id = m.user_id and v.created_at > m.created_at - interval '7 days' and v.amount_paise between m.amount_paise * 0.7 and m.amount_paise * 1.3)) another from missing_orders m join clicks k on k.id = m.click_id where m.status = 'open' and m.decide_by <= now() order by m.decide_by limit $1`, [limit]);
  for (const m of due) {
    try { if (m.wins < 3 && !m.another) { await decideMissing(m.id, true, null, { auto: true }); continue; } } catch (e) { if (!(e instanceof HttpError)) throw e; }
    await pool.query("update missing_orders set status = 'escalated' where id = $1 and status = 'open'", [m.id]);
  }
  return due.length;
}
