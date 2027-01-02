import type { AdminRisk, RiskRule } from "@cashvapas/shared";
import { pool, q, tx } from "./db";
import { conflict, notFound } from "./errors";
import { emit } from "./events";
import { looked } from "./safety";
/** Each rule only counts what people did, and says so in words. A person decides what it means. `level` is the count, so a flag comes back only when there is more of it. */
type Hit = { user?: string; brand?: string; level: number; detail: string };
const TYPED = "v.source in ('manual','place')", MONTH = "v.created_at > now() - interval '30 days'";
const RULES: Record<RiskRule, [sql: string, say: (r: any) => Hit]> = {
  many_returns: [`select v.user_id u, count(*) n, count(*) filter (where v.status = 'reversed') r from conversions v where ${MONTH} and v.user_id is not null group by 1 having count(*) >= 4 and count(*) filter (where v.status = 'reversed') * 2 >= count(*)`,
    (r) => ({ user: r.u, level: r.r, detail: `${r.r} of ${r.n} orders in 30 days were returned.` })],
  refused_reports: ["select user_id u, count(*) n from missing_orders where status = 'closed' and reason is distinct from 'Account deleted' and decided_at > now() - interval '90 days' and user_id is not null group by 1 having count(*) >= 3",
    (r) => ({ user: r.u, level: r.n, detail: `Our team turned down ${r.n} of their reports in 90 days.` })],
  shared_payee: ["select distinct p.user_id u, x.n from payouts p join (select lower(upi) upi, count(distinct user_id) n from payouts group by 1 having count(distinct user_id) >= 3) x on x.upi = lower(p.upi)",
    (r) => ({ user: r.u, level: r.n, detail: `${r.n} accounts withdraw to the same UPI ID.` })],
  sharing_ring: [`select v.sharer_id u, count(*) n, count(distinct v.user_id) f from conversions v where ${MONTH} and v.sharer_id is not null and v.status <> 'reversed' group by 1 having count(*) >= 5 and count(distinct v.user_id) <= 2`,
    (r) => ({ user: r.u, level: r.n, detail: `${r.n} shared orders in 30 days came from ${r.f === 1 ? "one buyer" : "two buyers"}.` })],
  quick_sales: [`select b, max(n) n from (select v.brand_id b, v.user_id, count(*) n from conversions v where ${TYPED} and v.created_at > now() - interval '1 day' and v.user_id is not null group by 1, 2 having count(*) >= 5) x group by 1`,
    (r) => ({ brand: r.b, level: r.n, detail: `${r.n} sales typed in for the same customer in 24 hours.` })],
  one_customer: [`select b, sum(n)::int n, max(n) top from (select v.brand_id b, v.user_id, count(*) n from conversions v where ${TYPED} and ${MONTH} and v.status <> 'reversed' group by 1, 2) x group by 1 having sum(n) >= 10 and max(n) * 2 > sum(n)`,
    (r) => ({ brand: r.b, level: r.top, detail: `${r.top} of ${r.n} typed-in sales in 30 days went to one customer.` })],
  new_accounts: [`select v.brand_id b, count(*) n, count(*) filter (where u.created_at > v.created_at - interval '7 days') f from conversions v join users u on u.id = v.user_id where ${TYPED} and ${MONTH} and v.status <> 'reversed' group by 1 having count(*) >= 10 and count(*) filter (where u.created_at > v.created_at - interval '7 days') * 5 >= count(*) * 4`,
    (r) => ({ brand: r.b, level: r.f, detail: `${r.f} of ${r.n} typed-in sales in 30 days went to accounts less than a week old.` })],
  refuses_orders: ["select brand_id b, count(*) n, count(*) filter (where status = 'declined') d from orders where created_at > now() - interval '30 days' and status <> 'cancelled' group by 1 having count(*) >= 10 and count(*) filter (where status = 'declined') * 2 >= count(*)",
    (r) => ({ brand: r.b, level: r.d, detail: `${r.d} of ${r.n} bills in 30 days were declined.` })],
};
/** Looks for patterns once an hour. It never blocks, holds or takes back anything. */
export async function watchRisk(): Promise<number> {
  let found = 0;
  for (const [rule, [sql, say]] of Object.entries(RULES)) for (const r of await q(pool, sql)) {
    const h = say(r);
    found += (await pool.query(`insert into risk_flags as f (rule, user_id, brand_id, detail, level) values ($1,$2,$3,$4,$5) on conflict (rule, user_id, brand_id) do update
      set detail = excluded.detail, level = excluded.level, times = f.times + 1, last_at = now(), status = 'open', note = null, decided_by = null, decided_at = null
      where excluded.level > f.level or (f.status <> 'open' and f.decided_at < now() - interval '30 days')`, [rule, h.user ?? null, h.brand ?? null, h.detail, h.level])).rowCount ?? 0;
  }
  return found;
}
export async function listRisk(me: string, show: "open" | "decided"): Promise<AdminRisk> {
  const flags = await q(pool, `select f.id, f.rule, coalesce(b.name, u.email, u.phone, 'Deleted account') who, f.user_id "userId", f.brand_id "brandId", f.detail, f.times, f.status, f.note, d.email "decidedBy", f.decided_at "decidedAt", f.first_at "firstAt", f.last_at "lastAt"
    from risk_flags f left join users u on u.id = f.user_id left join brands b on b.id = f.brand_id left join users d on d.id = f.decided_by where (f.status = 'open') = $1 order by f.last_at desc limit 100`, [show === "open"]);
  await looked(pool, me, "risk.viewed", flags.map((f) => f.userId).filter(Boolean));
  return { flags: flags as any };
}
/** Writes down what someone decided. Blocking a person or suspending a startup stays a separate step, with its own reason. `tell` is sent to them, word for word. */
export async function decideRisk(me: string, id: string, d: { status: "cleared" | "acted"; note: string; tell?: string }) {
  await tx(async (c) => {
    const [f] = await q(c, "select f.*, b.owner_id from risk_flags f left join brands b on b.id = f.brand_id where f.id = $1 for update of f", [id]);
    if (!f) throw notFound();
    if (f.status !== "open") throw conflict("decided", "Someone has already decided this one.");
    await c.query("update risk_flags set status = $2, note = $3, decided_by = $4, decided_at = now() where id = $1", [id, d.status, d.note, me]);
    const [log] = await q(c, "insert into audit_log (actor_id, action, target, data) values ($1,$2,$3,$4) returning id", [me, `risk.${d.status}`, f.user_id ?? f.brand_id, { rule: f.rule, detail: f.detail, note: d.note, ...(d.tell ? { told: d.tell } : {}) }]);
    if (d.tell) await emit(c, "flag.acted", String(log.id), f.user_id ?? f.owner_id, { why: d.tell });
  });
}
