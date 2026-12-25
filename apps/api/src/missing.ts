import { config } from "./config";
import { pool, q, tx } from "./db";
import { bad, conflict, HttpError, notFound } from "./errors";
import { emit } from "./events";
import { lockVisit, recordOrder } from "./rewards";
export const ANSWER_HOURS = 72;
/** "I ordered, but nothing showed up." If the startup doesn't answer in time, the shopper wins. */
export async function reportMissing(userId: string, i: { clickId: string; orderRef: string; amountPaise: number }) {
  return tx(async (c) => {
    // One at a time per person, so the limits below can't be raced.
    await c.query("select pg_advisory_xact_lock(hashtextextended($1, 11))", [userId]);
    await lockVisit(c, i.clickId);
    const [k] = await q(c, `select k.*, b.name, b.owner_id, k.created_at > now() - make_interval(days => $3) fresh, exists (select 1 from conversions v where v.click_id = k.id and v.external_id = $4) tracked,
        -- The store may number it differently and leave delivery out of the price.
        exists (select 1 from conversions v where v.click_id = k.id and v.amount_paise between $5 * 0.7 and $5) same
      from clicks k join brands b on b.id = k.brand_id where k.id = $1 and k.user_id = $2 and not k.is_test`, [i.clickId, userId, config.attributionDays, i.orderRef, i.amountPaise]);
    if (!k) throw notFound("We can’t find that visit.");
    if (!k.fresh) throw bad("too_late", `You can report a missing order for ${config.attributionDays} days after you visit the store.`);
    if (k.tracked || k.same) throw conflict("tracked", "That order is already in your wallet.");
    if ((await q(c, "select 1 from conversions where brand_id = $1 and external_id = $2", [k.brand_id, i.orderRef])).length) throw conflict("used", "That order number has already earned cashback.");
    const [n] = await q(c, "select count(*) n from missing_orders where user_id = $1 and status in ('open','escalated')", [userId]);
    if (n.n >= 3) throw conflict("too_many", "You have three reports waiting. We’ll sort those out first.");
    try {
      // A partner store has nobody here to ask, so our team decides.
      const [m] = await q(c, `insert into missing_orders (user_id, brand_id, click_id, order_ref, amount_paise, status, decide_by) values ($1,$2,$3,$4,$5,$6, now() + make_interval(hours => $7)) returning id, decide_by`,
        [userId, k.brand_id, k.id, i.orderRef, i.amountPaise, k.owner_id ? "open" : "escalated", ANSWER_HOURS]);
      await emit(c, "missing.reported", m.id, k.owner_id, { brand: k.name, paise: i.amountPaise, order: i.orderRef });
      return { id: m.id as string, decideBy: m.decide_by as Date };
    } catch (e: any) { if (e.code === "23505") throw conflict("reported", "You’ve already reported this one."); throw e; }
  });
}
type By = { ownerOf: string } | { admin: string } | { auto: true };
export async function decideMissing(id: string, approve: boolean, reason: string | null, by: By) {
  await tx(async (c) => {
    const [at] = await q(c, "select click_id from missing_orders where id = $1", [id]);
    if (at) await lockVisit(c, at.click_id);
    const [m] = await q(c, "select m.*, b.name, k.created_at clicked from missing_orders m join brands b on b.id = m.brand_id join clicks k on k.id = m.click_id where m.id = $1 for update of m", [id]);
    if (!m || ("ownerOf" in by && by.ownerOf !== m.brand_id)) throw notFound();
    if (m.status !== ("admin" in by ? "escalated" : "open")) throw conflict("decided", "This one has already been decided.");
    if (approve) {
      // Judged by the day they reported it, not the day it was decided.
      const r = await recordOrder(m.brand_id, { clickId: m.click_id, orderId: m.order_ref, amountPaise: m.amount_paise }, { source: "missing", asOf: m.created_at, c });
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
/** Runs every minute. Someone who wins this way often gets a person looking at the next one, and so does a second order from one visit. */
export async function settleOverdue(limit = 50): Promise<number> {
  const due = await q(pool, `select m.id, (select count(*) from missing_orders p where p.user_id = m.user_id and p.auto and p.created_at > now() - interval '90 days') wins, exists (select 1 from conversions v where v.click_id = m.click_id) another from missing_orders m where m.status = 'open' and m.decide_by <= now() order by m.decide_by limit $1`, [limit]);
  for (const m of due) {
    try { if (m.wins < 3 && !m.another) { await decideMissing(m.id, true, null, { auto: true }); continue; } } catch (e) { if (!(e instanceof HttpError)) throw e; }
    await pool.query("update missing_orders set status = 'escalated' where id = $1 and status = 'open'", [m.id]);
  }
  return due.length;
}
