import type { FastifyInstance } from "fastify";
import type { AdminOrder, AdminOrderRow } from "@cashvapas/shared";
import { z } from "zod";
import { requireStaff } from "../auth";
import { pool, q } from "../db";
import { notFound } from "../errors";
import { looked } from "../safety";

/** Enough to tell two people apart in a list, without showing who they are. */
const masked = (who: string | null) => !who ? null : who.includes("@") ? who.replace(/^(.{1,2})[^@]*/, "$1…") : `…${who.slice(-4)}`;
/** Every order, stall bill and report starts with a visit, so that is what ties them together here. */
export async function orderSearchRoutes(app: FastifyInstance) {
  app.get("/v1/admin/orders", async (req): Promise<{ orders: AdminOrderRow[] }> => {
    await requireStaff(req, "support");
    const s = z.object({ q: z.string().trim().max(120).default("") }).parse(req.query).q, low = s.toLowerCase(), like = `${low.replace(/[\\%_]/g, "\\$&")}%`, digits = s.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
    // With nothing typed, the latest ones. Each way of finding an order uses its own index.
    const ids = s.length < 3 ? `select id from (select click_id id, created_at from conversions order by created_at desc limit 40) a union select id from (select click_id id, created_at from orders order by created_at desc limit 40) b`
      : `select id from clicks where code = upper($1) union select click_id from conversions where external_id in ($1, '#' || $1, upper($1)) union select click_id from missing_orders where order_ref in ($1, '#' || $1) or payment_ref = $1 union select click_id from orders where payment_ref = $1
        union select click_id from (select v.click_id from users u join conversions v on v.user_id = u.id where u.email like $2 or ($3 <> '' and u.phone like $3) order by v.created_at desc limit 60) x
        union select click_id from (select o.click_id from users u join orders o on o.user_id = u.id where u.email like $2 or ($3 <> '' and u.phone like $3) order by o.created_at desc limit 60) y
        union select click_id from (select v.click_id from brands b join conversions v on v.brand_id = b.id where lower(b.name) like $2 order by v.created_at desc limit 60) z`;
    const rows = await q(pool, `select k.id, b.name "brandName", coalesce(k.code, v.external_id, m.order_ref) ref, coalesce(u.email, u.phone) who, coalesce(v.amount_paise, m.amount_paise, o.amount_paise) "amountPaise", v.status sale, o.status stall, m.status report, k.in_person "atStall", greatest(k.created_at, v.created_at, m.created_at) at
      from (${ids}) f join clicks k on k.id = f.id join brands b on b.id = k.brand_id left join users u on u.id = k.user_id left join orders o on o.click_id = k.id
      left join lateral (select * from conversions where click_id = k.id order by created_at desc limit 1) v on true left join lateral (select * from missing_orders where click_id = k.id order by created_at desc limit 1) m on true
      where not k.is_test order by at desc limit 50`, s.length < 3 ? [] : [s, like, digits.length >= 4 ? `+91${digits}%` : ""]);
    return { orders: rows.map((r) => ({ ...r, who: masked(r.who) })) };
  });
  app.get("/v1/admin/orders/:id", async (req): Promise<AdminOrder> => {
    const me = await requireStaff(req, "support"), { id } = z.object({ id: z.uuid() }).parse(req.params);
    const [k] = await q(pool, `select k.*, b.name brand, b.status brand_status, b.owner_id, coalesce(u.email, u.phone, case when u.id is null then null else 'Deleted account' end) who, coalesce(w.email, w.phone) owner, o.id oid, o.status ostatus, o.payment, o.handover, o.method, o.payment_ref, o.amount_paise said, o.offered_paise, o.reason oreason, o.expires_at, coalesce(p.name, 'Started by the seller') place, (select coalesce(s.email, s.phone, 'Deleted account') from users s where s.id = o.started_by) started_by,
        (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'pricePaise', i.price_paise, 'qty', i.qty, 'handed', i.handed) order by i.id), '[]') from order_items i where i.order_id = o.id) items
      from clicks k join brands b on b.id = k.brand_id left join users u on u.id = k.user_id left join users w on w.id = b.owner_id left join orders o on o.click_id = k.id left join places p on p.id = o.place_id where k.id = $1 and not k.is_test`, [id]);
    if (!k) throw notFound("We can’t find that order.");
    const [sales, reports, steps] = await Promise.all([
      q(pool, `select id, external_id "orderRef", amount_paise "amountPaise", refunded_paise "refundedPaise", cashback_paise "cashbackPaise", sharer_paise "sharerPaise", platform_paise "feePaise", status, source, confirm_at "confirmAt", checked_at "checkedAt", created_at "createdAt" from conversions where click_id = $1 order by created_at`, [id]),
      q(pool, `select id, order_ref "orderRef", amount_paise "amountPaise", status, reason, note, payment_ref "paymentRef", unanswered, decide_by "decideBy", created_at "createdAt", decided_at "decidedAt" from missing_orders where click_id = $1 order by created_at`, [id]),
      q(pool, `with v as (select id::text from conversions where click_id = $1), m as (select id::text from missing_orders where click_id = $1)
        select * from (
          select e.created_at at, 'order.' || e.what what, e.actor_id actor, e.data from order_events e join orders o on o.id = e.order_id where o.click_id = $1
          union all select a.created_at, a.action, a.actor_id, null from brand_activity a where a.target::text in (select id from v) and not exists (select 1 from orders where click_id = $1)
          union all select created_at, 'report.sent', user_id, jsonb_build_object('amountPaise', amount_paise) from missing_orders where click_id = $1 and not exists (select 1 from orders where click_id = $1)
          union all select decided_at, 'report.' || status, null, jsonb_build_object('reason', reason) from missing_orders d where click_id = $1 and decided_at is not null and not exists (select 1 from audit_log l where l.target = d.id::text) and not exists (select 1 from orders where click_id = $1)
          union all select l.created_at, l.action, l.actor_id, l.data from audit_log l where l.target in (select id from m)
          union all select created_at, 'sale.recorded', null, jsonb_build_object('amountPaise', amount_paise, 'source', source) from conversions where click_id = $1
          union all select r.created_at, 'money.refund', null, jsonb_build_object('amountPaise', r.amount_paise) from refunds r where r.conversion_id::text in (select id from v)
          union all select j.created_at, 'money.' || split_part(j.ref, ':', 1), null, jsonb_build_object('paise', (select e.amount_paise from entries e join accounts a on a.id = e.account_id where e.journal_id = j.id and a.owner_id = $2 and a.kind in ('user_pending','user_available','points_pending','points_available') order by e.amount_paise desc limit 1))
            from journals j where j.ref in (select x || id from v, unnest(array['order:','confirm:','reverse:']) x) or j.ref in (select 'correct:' || id from m)
        ) s order by at, what`, [id, k.user_id])]);
    const names = new Map((await q(pool, "select id, coalesce(email, phone, 'Deleted account') name, staff is not null or role = 'admin' team from users where id = any($1)", [[...new Set(steps.map((s) => s.actor).filter(Boolean))]])).map((u) => [u.id, u]));
    await looked(pool, me.id, "orders.viewed", k.user_id ? [k.user_id] : []);
    return { id: k.id, brandId: k.brand_id, brandName: k.brand, suspended: k.brand_status === "suspended", owner: k.owner, who: k.who, userId: k.user_id, code: k.code, at: k.created_at, shared: !!k.sharer_id, rates: { userBps: k.user_bps, sharerBps: k.sharer_bps, feeBps: k.platform_bps, orderCapPaise: k.order_cap_paise, holdDays: k.hold_days, minOrderPaise: k.min_order_paise, flatPaise: k.flat_paise, version: k.offer_version },
      stall: k.oid ? { id: k.oid, place: k.place, startedBy: k.started_by, items: k.items, status: k.ostatus, payment: k.payment, handover: k.handover, method: k.method, paymentRef: k.payment_ref, amountPaise: k.said, offeredPaise: k.offered_paise, reason: k.oreason, expiresAt: k.expires_at } : null, sales: sales as any, reports: reports as any,
      steps: [{ at: k.created_at, what: k.in_person ? "visit.scan" : "visit.link", by: k.who, role: "customer" as const, data: null }, ...steps.map((s) => { const n = names.get(s.actor); return { at: s.at, what: s.what, by: n?.name ?? null, role: !s.actor ? "system" as const : s.actor === k.user_id ? "customer" as const : n?.team ? "team" as const : "seller" as const, data: s.data }; })] };
  });
}
