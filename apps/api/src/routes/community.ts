import type { FastifyInstance } from "fastify";
import type { Backed, Business } from "@cashvapas/shared";
import { z } from "zod";
import { WORKS_FOR } from "../team";
import { clearSession, fromApp, requireStaff, requireConfirmed, requireUser } from "../auth";
import { brandCard } from "../cards";
import { pool, q, tx } from "../db";
import { conflict, notFound } from "../errors";
import { balance } from "../ledger";
import { escalateMissing, reportMissing } from "../missing";
import { VISIBLE } from "../rewards";
import { note } from "../order-log";
const Slug = z.object({ slug: z.string().max(80) }), Id = z.object({ id: z.uuid() });
const CARD = "b.id, b.slug, b.name, b.tagline, b.category, b.palette, b.photos, b.customers, b.rating_sum, b.rating_count, b.kind, b.reward";
const brandId = async (slug: string) => { const [b] = await q(pool, "select id from brands where slug = $1 and status = 'approved'", [slug]); if (!b) throw notFound(); return b.id as string; };

export async function communityRoutes(app: FastifyInstance) {
  app.get("/v1/backed", async (req): Promise<Backed> => {
    const u = await requireUser(req);
    const [backed, saved] = await Promise.all([
      q(pool, `select ${CARD}, c.number, c.created_at since, (select count(*) from conversions v where v.brand_id = b.id and v.user_id = $1 and v.status <> 'reversed') orders, r.rating, r.body
        from customers c join brands b on b.id = c.brand_id left join reviews r on r.brand_id = b.id and r.user_id = $1 where c.user_id = $1 and ${VISIBLE} order by c.created_at desc limit 200`, [u.id]),
      q(pool, `select ${CARD}, (select max(o.public_bps) from offers o where o.brand_id = b.id and o.status = 'live') bps from saves s join brands b on b.id = s.brand_id where s.user_id = $1 and ${VISIBLE} and (b.in_app or not $2::boolean) order by s.created_at desc limit 200`, [u.id, fromApp(req)])]);
    // An order that was sent back doesn't make someone a customer.
    return { backed: backed.filter((r) => r.orders > 0).map((r) => ({ brand: brandCard(r), number: r.number, since: r.since, orders: r.orders, review: r.rating ? { rating: r.rating, body: r.body } : null })), saved: saved.map((r) => ({ brand: brandCard(r), publicBps: r.bps })) };
  });
  app.post("/v1/brands/:slug/save", async (req) => {
    const u = await requireUser(req), id = await brandId(Slug.parse(req.params).slug), { on } = z.object({ on: z.boolean() }).parse(req.body);
    await pool.query(on ? "insert into saves (user_id, brand_id) values ($1,$2) on conflict do nothing" : "delete from saves where user_id = $1 and brand_id = $2", [u.id, id]);
    return { ok: true };
  });
  app.post("/v1/brands/:slug/review", async (req) => {
    const u = await requireUser(req), id = await brandId(Slug.parse(req.params).slug);
    const r = z.object({ rating: z.number().int().min(1, "Choose from one to five stars.").max(5), body: z.string().trim().max(600).default("") }).parse(req.body);
    if (!(await q(pool, "select 1 from conversions v join brands b on b.id = v.brand_id where v.brand_id = $1 and v.user_id = $2 and v.status <> 'reversed' and b.owner_id is distinct from $2 and not " + WORKS_FOR("b.id", "$2") + " limit 1", [id, u.id])).length) throw conflict("not_a_customer", "Only people who bought something can write a review.");
    await tx(async (c) => {
      await c.query("select 1 from brands where id = $1 for no key update", [id]);
      const [old] = await q(c, "select rating, hidden from reviews where brand_id = $1 and user_id = $2", [id, u.id]);
      if (old?.hidden) throw conflict("hidden", "Our team removed your review, so it can’t be changed.");
      await c.query("insert into reviews (brand_id, user_id, rating, body) values ($1,$2,$3,$4) on conflict (brand_id, user_id) do update set rating = excluded.rating, body = excluded.body, created_at = now(), reply = null", [id, u.id, r.rating, r.body]);
      await c.query("update brands set rating_sum = rating_sum + $2, rating_count = rating_count + $3 where id = $1", [id, r.rating - (old?.rating ?? 0), old ? 0 : 1]);
    });
    return { ok: true };
  });

  // ---------- Missing orders ----------
  app.get("/v1/visits", async (req) => {
    const u = await requireUser(req);
    const [visits, reports] = await Promise.all([
      q(pool, `select * from (select distinct on (k.brand_id) k.id "clickId", b.name "brandName", b.slug "brandSlug", k.code, k.created_at at from clicks k join brands b on b.id = k.brand_id
        where k.user_id = $1 and not k.is_test and not k.in_person and k.user_bps > 0 and k.created_at > now() - interval '30 days'
          and not exists (select 1 from conversions v where v.click_id = k.id) and not exists (select 1 from missing_orders m where m.click_id = k.id and (k.code is not null or m.status in ('open','escalated'))) order by k.brand_id, k.created_at desc) x order by at desc limit 20`, [u.id]),
      q(pool, `select m.id, b.name "brandName", m.order_ref "orderRef", m.amount_paise "amountPaise", m.status, m.auto, m.reason, m.decide_by "decideBy", m.created_at "createdAt" from missing_orders m join brands b on b.id = m.brand_id left join clicks k on k.id = m.click_id where m.user_id = $1 and k.in_person is not true order by m.created_at desc limit 20`, [u.id])]);
    return { visits, reports };
  });
  app.post("/v1/missing", async (req) => {
    const u = await requireUser(req);
    return reportMissing(u.id, z.object({ clickId: z.uuid(), orderRef: z.string().trim().min(1, "Enter the order number.").max(100).optional(), amountPaise: z.number().int().positive("Enter what you paid.").max(1e9), paymentRef: z.string().trim().max(40, "That reference is too long.").optional() }).parse(req.body));
  });
  app.post("/v1/missing/:id/escalate", async (req) => { await escalateMissing((await requireUser(req)).id, Id.parse(req.params).id); return { ok: true }; });

  // ---------- Leaving ----------
  app.get("/v1/account/leaving", async (req) => {
    const u = await requireUser(req);
    const [availablePaise, pendingPaise, ready, waiting] = await Promise.all((["user_available", "user_pending", "points_available", "points_pending"] as const).map((k) => balance(pool, k, u.id))) as [number, number, number, number];
    return { availablePaise, pendingPaise, pointsPaise: ready + waiting };
  });
  /** Everything we hold about someone, in one file they can keep. */
  app.get("/v1/account/export", async (req) => {
    const { user: u } = await requireConfirmed(req), list = (sql: string) => q(pool, sql, [u.id]);
    const [[account], visits, orders, withdrawals, gifts, reviews, saved, missing, devices, work, inPerson, support, unfinished] = await Promise.all([
      list("select u.email, u.phone, u.name, u.is_member campus_member, c.name campus, u.whatsapp_at whatsapp_updates_since, u.created_at joined from users u left join campuses c on c.id = u.campus_id where u.id = $1"),
      list("select b.name store, k.created_at at from clicks k join brands b on b.id = k.brand_id where k.user_id = $1 order by k.created_at desc limit 20000"),
      list("select b.name store, v.external_id order_number, v.amount_paise / 100.0 rupees, v.cashback_paise / 100.0 cashback, v.reward paid_in, v.status, v.created_at at from conversions v join brands b on b.id = v.brand_id where v.user_id = $1 order by v.created_at desc"),
      list("select amount_paise / 100.0 rupees, upi, status, created_at at from payouts where user_id = $1 order by created_at desc"),
      list("select shop, amount_paise / 100.0 rupees, status, created_at at from gift_cards where user_id = $1 order by created_at desc"),
      list("select b.name store, r.rating, r.body, r.created_at at from reviews r join brands b on b.id = r.brand_id where r.user_id = $1"),
      list("select b.name store from saves s join brands b on b.id = s.brand_id where s.user_id = $1"),
      list("select b.name store, m.order_ref order_number, m.amount_paise / 100.0 rupees, m.payment_ref payment_reference, m.note, m.status, m.created_at at from missing_orders m join brands b on b.id = m.brand_id where m.user_id = $1"),
      list("select label device, created_at signed_in, seen_at last_seen from sessions where user_id = $1"),
      list("select b.name store, m.joined_at since from brand_members m join brands b on b.id = m.brand_id where m.user_id = $1"),
      list("select b.name store, coalesce(p.name, 'Started by the seller') place, o.amount_paise / 100.0 rupees, o.status, o.payment, o.handover, (select string_agg(i.qty || ' x ' || i.name, ', ' order by i.id) from order_items i where i.order_id = o.id) items, o.method paid_by, o.payment_ref payment_reference, o.created_at at from orders o left join places p on p.id = o.place_id join brands b on b.id = o.brand_id where o.user_id = $1 order by o.created_at desc"),
      list("select t.topic, m.from_team, m.body, m.created_at at from tickets t join ticket_messages m on m.ticket_id = t.id and not m.internal where t.user_id = $1 order by m.id"),
      list("select data, updated_at from brand_drafts where user_id = $1")]);
    return { account, visits, orders, withdrawals, gift_cards: gifts, reviews, saved, missing_orders: missing, devices, works_for: work, in_person_orders: inPerson, messages_to_us: support, unfinished_application: unfinished };
  });
  app.post("/v1/account/delete", async (req, reply) => {
    const { user: u } = await requireConfirmed(req), { lose } = z.object({ lose: z.number().int().min(0) }).parse(req.body);
    await tx(async (c) => {
      await c.query("update missing_orders set status = 'closed', reason = 'Account deleted' where user_id = $1 and status in ('open','escalated')", [u.id]);
      await c.query("update missing_orders set payment_ref = null, note = null where user_id = $1", [u.id]);
      for (const o of await q(c, "update orders set status = 'cancelled', payment = 'none', offered_paise = null, offered_by = null where user_id = $1 and status in ('waiting','expired') returning id", [u.id])) await note(c, o.id, u.id, "cancelled");
      await c.query("update orders set payment_ref = null where user_id = $1", [u.id]);
      const accounts = await q(c, "select balance_paise b from accounts where owner_id = $1 and kind in ('user_pending','user_available','points_pending','points_available') order by kind for update", [u.id]);
      if ((await q(c, "select 1 from brands where owner_id = $1", [u.id])).length) throw conflict("has_startup", "You have a startup on Cashvapas. Contact us and we’ll close both together.");
      if ((await q(c, "select 1 from payouts where user_id = $1 and status = 'requested'", [u.id])).length) throw conflict("payout_waiting", "A withdrawal is still on its way. Delete your account once it arrives.");
      if ((await q(c, "select 1 from gift_cards where user_id = $1 and status = 'requested'", [u.id])).length) throw conflict("gift_waiting", "A gift card is still on its way. Delete your account once it arrives.");
      // They agreed to give up an exact amount. If it changed since, show them the new one.
      const now = accounts.reduce((n, a) => n + a.b, 0);
      if (now !== lose) throw conflict("balance_changed", "Your balance just changed. Check it and confirm again.");
      for (const t of ["sessions", "passkeys", "devices", "notifications", "saves", "push_muted", "drop_reminders", "auth_challenges", "brand_members", "brand_drafts"]) await c.query(`delete from ${t} where user_id = $1`, [u.id]);
      await c.query("delete from brand_members where email = $1", [u.email]);
      await c.query("update gift_cards set code_enc = null where user_id = $1", [u.id]);
      await c.query("update reviews set body = '' where user_id = $1", [u.id]);
      await c.query("update ticket_messages set body = '' where ticket_id in (select id from tickets where user_id = $1)", [u.id]);
      await c.query("update tickets set status = 'closed' where user_id = $1", [u.id]);
      await c.query("update users set email = null, phone = null, whatsapp_at = null, name = 'Deleted', is_member = false, campus_id = null, role = 'user', staff = null, ref_code = 'x' || id, deleted_at = now() where id = $1", [u.id]);
    });
    clearSession(reply);
    return { ok: true };
  });

  // ---------- How the business is doing ----------
  app.get("/v1/admin/business", async (req): Promise<Business> => {
    await requireStaff(req, "reports");
    const [[t], weeks, [x]] = await Promise.all([
      q(pool, `select count(*) orders, coalesce(sum(amount_paise - refunded_paise),0)::bigint "salesPaise", coalesce(sum(cashback_paise + sharer_paise),0)::bigint "cashbackPaise", coalesce(sum(platform_paise),0)::bigint "feesPaise", count(distinct user_id) buyers,
          count(*) filter (where source <> 'missing') tracked from conversions where status <> 'reversed' and created_at > now() - interval '30 days'`),
      q(pool, `with sold as (select date_trunc('week', created_at at time zone 'Asia/Kolkata') w, sum(amount_paise - refunded_paise)::bigint sales, count(distinct user_id) buyers from conversions
          where status <> 'reversed' and created_at >= (date_trunc('week', now() at time zone 'Asia/Kolkata') - interval '11 weeks') at time zone 'Asia/Kolkata' group by 1)
        select to_char(g.w, 'YYYY-MM-DD') week, coalesce(sales, 0)::bigint "salesPaise", coalesce(buyers, 0) buyers
        from generate_series(date_trunc('week', now() at time zone 'Asia/Kolkata') - interval '11 weeks', date_trunc('week', now() at time zone 'Asia/Kolkata'), interval '1 week') g(w) left join sold using (w) order by g.w`),
      q(pool, `with b as (select count(*) n from conversions where status <> 'reversed' and user_id is not null group by user_id)
        select (select count(*) from b where n > 1) repeat, (select count(*) from b) ever,
        (select count(*) from connections where status = 'live') live, (select count(*) from connections where status = 'failing') failing, (select count(*) from users where deleted_at is null) people`)]);
    return { ...t, weeks, repeatBuyers: x.repeat, buyersEver: x.ever, storesLive: x.live, storesFailing: x.failing, people: x.people };
  });
}
