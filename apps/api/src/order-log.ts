import type { PoolClient } from "pg";
import { q } from "./db";
import { conflict } from "./errors";
export type What = "placed" | "paid" | "cancelled" | "expired" | "amount" | "agreed" | "confirmed" | "declined" | "reported" | "approved" | "refused" | "refunded" | "returned" | "started" | "handed" | "got";
/** Every change to an in-person order leaves a line nobody can edit. `actor` is null when the system did it. */
export const note = (c: PoolClient, orderId: string, actor: string | null, what: What, data: object | null = null) => c.query("insert into order_events (order_id, actor_id, what, data) values ($1,$2,$3,$4)", [orderId, actor, what, data]);
/** A declined order frees its payment reference. Before it counts after all, check nobody has used that reference since. */
export async function refIsFree(c: PoolClient, orderId: string) {
  if ((await q(c, "select 1 from orders o join orders x on x.brand_id = o.brand_id and x.payment_ref = o.payment_ref and x.id <> o.id and x.status not in ('declined','cancelled') where o.id = $1", [orderId])).length) throw conflict("ref_used", "The payment reference on this order is already on another one, so it can’t count twice.");
}
/** A report about an in-person order was decided, so the order follows. Call with the visit locked. */
export async function followReport(c: PoolClient, clickId: string, actor: string, d: { approved: true; amountPaise: number } | { approved: false; reason: string | null }) {
  const [o] = await q(c, "select id, status from orders where click_id = $1 for update", [clickId]);
  if (!o) return;
  if (d.approved) await refIsFree(c, o.id);
  if (d.approved) await c.query("update orders set status = 'accepted', payment = 'received', handover = case when hand_later then handover else 'done' end, amount_paise = $2, offered_paise = null, offered_by = null, decided_at = coalesce(decided_at, now()) where id = $1", [o.id, d.amountPaise]);
  // An order that already counted keeps counting: the team only refused to change it.
  else if (o.status !== "accepted") await c.query("update orders set status = 'declined', reason = $2, offered_paise = null, offered_by = null, decided_at = now() where id = $1", [o.id, d.reason]);
  await note(c, o.id, actor, d.approved ? "approved" : "refused", d.approved ? { amountPaise: d.amountPaise } : { reason: d.reason });
}
