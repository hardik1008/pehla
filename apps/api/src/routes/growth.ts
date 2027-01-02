import type { FastifyInstance } from "fastify";
import type { Growth } from "@cashvapas/shared";
import { z } from "zod";
import { requireStaff, requireStaffConfirmed } from "../auth";
import { pool, q, tx } from "../db";
/** Orders that count when we judge the business: not returned, and not founders buying from themselves. */
const REAL = "v.status <> 'reversed' and v.user_id is not null and v.user_id is distinct from b.owner_id";
const IST = "at time zone 'Asia/Kolkata'";
const EXPORTS = {
  // Fees per startup, for invoices. Released fees only, because pending ones can still be returned.
  fees: `select b.name startup, case b.kind when 'partner' then 'Commission kept' else 'Order fees' end item, sum(e.amount_paise) / 100.0 rupees from entries e join accounts a on a.id = e.account_id and a.kind = 'platform_revenue' join journals j on j.id = e.journal_id join conversions v on j.ref = 'confirm:' || v.id join brands b on b.id = v.brand_id where j.created_at >= $1 and j.created_at < $2 group by b.id, b.name, b.kind
    union all select b.name, 'Sponsored places', sum(p.amount_paise) / 100.0 from promotions p join offers o on o.id = p.offer_id join brands b on b.id = o.brand_id where p.starts_at >= $1 and p.starts_at < $2 group by b.id, b.name order by 1, 2`,
  topups: `select t.paid_at ${IST} paid_at, b.name startup, t.amount_paise / 100.0 rupees, t.fee_paise / 100.0 gateway_fee, t.returned_paise / 100.0 taken_back, t.payment_id from topups t join brands b on b.id = t.brand_id where t.status = 'paid' and t.paid_at >= $1 and t.paid_at < $2 order by 1`,
  withdrawals: `select p.settled_at ${IST} paid_at, p.user_id account, p.upi, p.amount_paise / 100.0 rupees, p.fee_paise / 100.0 transfer_fee, p.reference bank_reference from payouts p where p.status = 'paid' and p.settled_at >= $1 and p.settled_at < $2 order by 1`,
};
/** Spreadsheets run text that starts like a formula, and people choose their own names. */
const cell = (v: unknown) => { const s = v instanceof Date ? v.toISOString().slice(0, 19).replace("T", " ") : String(v ?? ""), safe = /^[=+\-@\t\r]/.test(s) && typeof v !== "number" ? `'${s}` : s; return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };

export async function growthRoutes(app: FastifyInstance) {
  let last: { at: number; value: Promise<Growth> } | undefined;
  app.get("/v1/admin/growth", async (req): Promise<Growth> => {
    await requireStaff(req, "reports");
    if (!last || Date.now() - last.at > 60_000) { const mine = { at: Date.now(), value: growth() }; last = mine; mine.value.catch(() => { if (last === mine) last = undefined; }); }
    return last.value;
  });
  app.get("/v1/admin/export", async (req): Promise<{ name: string; csv: string }> => {
    const admin = await requireStaffConfirmed(req, "money"), p = z.object({ what: z.enum(["fees", "topups", "withdrawals"]), month: z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/, "Choose a month.") }).parse(req.query);
    const from = new Date(`${p.month}-01T00:00:00+05:30`), [y, m] = p.month.split("-").map(Number) as [number, number], to = new Date(`${m === 12 ? y + 1 : y}-${String((m % 12) + 1).padStart(2, "0")}-01T00:00:00+05:30`);
    const r = await tx(async (c) => { await c.query("set local statement_timeout = '30s'"); await c.query("insert into audit_log (actor_id, action, target, data) values ($1,'money.exported',$2,$3)", [admin.id, p.what, { month: p.month }]); return c.query(EXPORTS[p.what], [from, to]); });
    return { name: `cashvapas-${p.what}-${p.month}.csv`, csv: [r.fields.map((f) => f.name), ...r.rows.map((x) => r.fields.map((f) => x[f.name]))].map((l) => l.map(cell).join(",")).join("\r\n") };
  });
}
async function growth(): Promise<Growth> {
  const run = <T = any>(sql: string) => tx(async (c) => { await c.query("set local statement_timeout = '20s'"); return q<T>(c, sql); });
  const [months, cohorts, [s], campuses] = await Promise.all([
    run(`with g as (select generate_series(date_trunc('month', now() ${IST}) - interval '11 months', date_trunc('month', now() ${IST}), interval '1 month') m),
      o as (select date_trunc('month', v.created_at ${IST}) m, count(*) orders, count(distinct v.user_id) buyers, sum(v.amount_paise - v.refunded_paise)::bigint sales, sum(v.platform_paise)::bigint fees from conversions v join brands b on b.id = v.brand_id where ${REAL} and v.created_at > now() - interval '13 months' group by 1),
      f as (select date_trunc('month', first ${IST}) m, count(*) n from (select min(v.created_at) first from conversions v join brands b on b.id = v.brand_id where ${REAL} group by v.user_id) x group by 1),
      p as (select date_trunc('month', starts_at ${IST}) m, sum(amount_paise)::bigint n from promotions group by 1),
      c as (select m, sum(n)::bigint n from (select date_trunc('month', paid_at ${IST}) m, fee_paise n from topups where status = 'paid' union all select date_trunc('month', settled_at ${IST}), fee_paise from payouts where status = 'paid') x group by 1)
      select to_char(g.m, 'YYYY-MM') "month", coalesce(orders,0) orders, coalesce(buyers,0) buyers, coalesce(f.n,0) "newBuyers", coalesce(sales,0)::bigint "salesPaise", coalesce(fees,0)::bigint "feesPaise", coalesce(p.n,0)::bigint "sponsoredPaise", coalesce(c.n,0)::bigint "costPaise"
      from g left join o using (m) left join f using (m) left join p using (m) left join c using (m) order by g.m`),
    run(`with v as (select v.user_id u, date_trunc('month', v.created_at ${IST}) m from conversions v join brands b on b.id = v.brand_id where ${REAL} group by 1, 2), f as (select u, min(m) f from v group by 1),
      n as (select f, count(*) size from f group by 1), k as (select f.f, (extract(year from age(v.m, f.f)) * 12 + extract(month from age(v.m, f.f)))::int i, count(*) n from f join v using (u) group by 1, 2)
      select to_char(n.f, 'YYYY-MM') "month", n.size, (select array_agg(coalesce(k.n, 0) order by g.i) from generate_series(1, least(5, (extract(year from age(date_trunc('month', now() ${IST}), n.f)) * 12 + extract(month from age(date_trunc('month', now() ${IST}), n.f)))::int)) g(i) left join k on k.f = n.f and k.i = g.i) back
      from n where n.f >= date_trunc('month', now() ${IST}) - interval '11 months' order by n.f`),
    // Only people who have had the full 60 days are judged, so a busy last week can't flatter or hurt the number.
    run(`with v as (select v.user_id u, v.created_at t, v.source, v.brand_id from conversions v join brands b on b.id = v.brand_id where ${REAL}), f as (select u, min(t) t from v group by 1), ripe as (select * from f where t < now() - interval '60 days'),
      paid as (select brand_id, count(*) n from (select brand_id from topups where status = 'paid' union all select (target)::uuid from audit_log where action = 'brand.fund') x group by 1)
      select (select count(*) from ripe) "ripeBuyers", (select count(*) from ripe r where exists (select 1 from v where v.u = r.u and v.t > r.t and v.t <= r.t + interval '60 days')) "cameBack",
        (select count(*) from v where t > now() - interval '30 days') orders, (select count(*) from v where t > now() - interval '30 days' and source <> 'missing') tracked,
        (select count(distinct brand_id) from v where t > now() - interval '30 days') selling, (select count(*) from paid) "paidOnce", (select count(*) from paid where n > 1) "paidAgain"`),
    run(`with v as (select v.user_id u, sum(v.amount_paise - v.refunded_paise)::bigint sales from conversions v join brands b on b.id = v.brand_id where ${REAL} and v.created_at > now() - interval '30 days' group by 1)
      select coalesce(c.name, 'No campus') name, count(*) people, count(v.u) buyers, coalesce(sum(v.sales),0)::bigint "salesPaise" from users u left join campuses c on c.id = u.campus_id left join v on v.u = u.id where u.deleted_at is null group by c.id, c.name order by 4 desc, 2 desc limit 100`)]);
  return { months, cohorts: cohorts.map((c) => ({ ...c, back: c.back ?? [] })), ...s, campuses };
}
