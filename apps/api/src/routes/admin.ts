import type { FastifyInstance } from "fastify";
import type { AdminPerson, AdminQueue, AdminReview, AuditEntry } from "@pehla/shared";
import { z } from "zod";
import { requireAdmin, requireAdminConfirmed } from "../auth";
import { pool, q, tx } from "../db";
import { conflict, notFound } from "../errors";
import { emit } from "../events";
import { sharedBalance } from "../ledger";
import { fundBrand, settlePayout } from "../rewards";
import { clearFeedCache } from "./public";
const Id = z.object({ id: z.uuid() });
// Banks print the same reference in different ways, and it must only ever be credited once.
const reference = z.string().transform((s) => s.replace(/\s+/g, "").toUpperCase()).pipe(z.string().min(4, "Enter the bank reference.").max(80));

export async function adminRoutes(app: FastifyInstance) {
  app.get("/v1/admin/queue", async (req): Promise<AdminQueue> => {
    await requireAdmin(req);
    const [brands, offers, payouts, revenuePaise, drops, [dead], missing] = await Promise.all([
      q(pool, `select b.id, b.slug, b.name, b.tagline, b.story, b.category, b.palette, b.website_url "websiteUrl", b.status, coalesce(u.email, u.phone) "ownerEmail", coalesce(a.balance_paise,0) "fundsPaise", b.kind, b.credit_paise "creditPaise", (select x.status from connections x where x.brand_id = b.id) connection, (select x.problem from connections x where x.brand_id = b.id) problem
        from brands b left join users u on u.id = b.owner_id left join accounts a on a.kind = 'brand_funds' and a.owner_id = b.id order by (b.status = 'review') desc, b.created_at desc limit 200`),
      q(pool, `select o.id, o.title, b.name "brandName", o.landing_url "landingUrl", o.member_bps "memberBps", o.public_bps "publicBps", o.sharer_bps "sharerBps", o.budget_paise "budgetPaise" from offers o join brands b on b.id = o.brand_id where o.status = 'review' order by o.created_at limit 100`),
      q(pool, `select p.id, p.amount_paise "amountPaise", p.upi, p.status, p.created_at "createdAt", coalesce(u.email, u.phone) email from payouts p join users u on u.id = p.user_id where p.status = 'requested' order by p.created_at limit 100`),
      sharedBalance(pool, "platform_revenue"),
      q(pool, `select d.id, b.name "brandName", o.title "offerTitle", d.user_bps bps, d.slots, d.starts_at "startsAt", d.ends_at "endsAt", coalesce(a.balance_paise,0) "fundsPaise",
        (d.slots * o.order_cap_paise * (d.user_bps + o.sharer_bps + o.platform_bps) / 10000)::bigint "maxCostPaise"
        from drops d join offers o on o.id = d.offer_id join brands b on b.id = o.brand_id left join accounts a on a.kind = 'brand_funds' and a.owner_id = b.id where d.status = 'review' and d.ends_at > now() order by d.starts_at limit 100`),
      q(pool, "select (select count(*) from deliveries where status = 'dead') + (select count(*) from push_deliveries where status = 'dead' and next_at > now() - interval '7 days') n"),
      q(pool, `select m.id, b.name "brandName", m.order_ref "orderRef", m.amount_paise "amountPaise", m.reason, m.created_at "createdAt", k.created_at "clickedAt", (select count(*) from missing_orders p where p.user_id = m.user_id) reports from missing_orders m join brands b on b.id = m.brand_id join clicks k on k.id = m.click_id where m.status = 'escalated' order by m.created_at limit 100`),
    ]);
    return { brands, offers, payouts, revenuePaise, drops, deadDeliveries: dead.n, missing };
  });
  const setStatus = (table: "brands" | "offers" | "drops", allowed: [string, ...string[]]) => async (req: any) => {
    const admin = await requireAdmin(req), { id } = Id.parse(req.params), { status } = z.object({ status: z.enum(allowed) }).parse(req.body);
    if (table === "offers" && status === "live" && !(await q(pool, "select 1 from offers o join connections x on x.brand_id = o.brand_id where o.id = $1 and x.status <> 'setup'", [id])).length) throw conflict("not_connected", "This store hasn’t passed its connection test yet.");
    await tx(async (c) => {
      const [r] = await q(c, `update ${table} set status = $2 where id = $1 returning id`, [id, status]);
      if (!r) throw notFound();
      await c.query("insert into audit_log (actor_id, action, target) values ($1,$2,$3)", [admin.id, `${table}.${status}`, id]);
      if (table === "drops" && status === "approved") {
        const [d] = await q(c, "select d.*, b.name, b.slug, b.id brand_id from drops d join offers o on o.id = d.offer_id join brands b on b.id = o.brand_id where d.id = $1", [id]);
        for (const s of await q(c, "select user_id from saves where brand_id = $1", [d.brand_id])) await emit(c, "drop.new", `${id}:${s.user_id}`, s.user_id, { brand: d.name, slug: d.slug, bps: d.user_bps, slots: d.slots, startsAt: d.starts_at.toISOString() });
      }
    }).catch((e) => { if (e.code === "23P01") throw conflict("overlap", "This offer has another drop at that time."); throw e; });
    clearFeedCache();
    return { ok: true };
  };
  app.post("/v1/admin/brands/:id/status", setStatus("brands", ["approved", "suspended"]));
  app.post("/v1/admin/offers/:id/status", setStatus("offers", ["live", "rejected"]));
  app.post("/v1/admin/drops/:id/status", setStatus("drops", ["approved", "rejected", "cancelled"]));
  app.post("/v1/admin/brands/:id/funds", async (req) => {
    const admin = await requireAdminConfirmed(req), { id } = Id.parse(req.params);
    const b = z.object({ amountPaise: z.number().int().positive().max(1e10), reference }).parse(req.body);
    await fundBrand(id, b.amountPaise, b.reference, admin.id);
    clearFeedCache();
    return { ok: true };
  });
  app.post("/v1/admin/payouts/:id/settle", async (req) => {
    const admin = await requireAdminConfirmed(req), { id } = Id.parse(req.params);
    const b = z.object({ status: z.enum(["paid", "failed"]), reference }).parse(req.body);
    await settlePayout(id, b.status, b.reference, admin.id);
    return { ok: true };
  });

  // ---------- People ----------
  app.get("/v1/admin/people", async (req): Promise<{ people: AdminPerson[] }> => {
    await requireAdmin(req);
    const s = z.object({ q: z.string().trim().min(3, "Type at least three characters.").max(120) }).parse(req.query).q.toLowerCase(), like = `${s.replace(/[\\%_]/g, "\\$&")}%`, digits = s.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
    return { people: await q(pool, `select u.id, u.email, u.phone, u.role, u.is_member "isMember", u.created_at "createdAt", u.blocked_at "blockedAt", u.block_reason "blockReason",
        coalesce((select balance_paise from accounts where kind = 'user_available' and owner_id = u.id),0) "availablePaise", coalesce((select balance_paise from accounts where kind = 'user_pending' and owner_id = u.id),0) "pendingPaise",
        (select count(*) from conversions v where v.user_id = u.id and v.status <> 'reversed') orders, (select count(*) from conversions v where v.user_id = u.id and v.status = 'reversed') returned,
        (select count(*) from missing_orders m where m.user_id = u.id) reports, (select name from brands b where b.owner_id = u.id limit 1) brand
      from users u where u.deleted_at is null and (u.email like $1 or ($2 <> '' and u.phone like $2)) order by u.created_at desc limit 20`, [like, digits.length >= 3 ? `+91${digits}%` : ""]) };
  });
  app.post("/v1/admin/people/:id/block", async (req) => {
    const admin = await requireAdminConfirmed(req), { id } = Id.parse(req.params);
    const b = z.discriminatedUnion("on", [z.object({ on: z.literal(true), reason: z.string().trim().min(5, "Say why in a few words.").max(300) }), z.object({ on: z.literal(false) })]).parse(req.body);
    if (id === admin.id) throw conflict("self", "You can’t block yourself.");
    await tx(async (c) => {
      const r = await c.query("update users set blocked_at = case when $2 then now() end, block_reason = $3 where id = $1 and deleted_at is null and role <> 'admin'", [id, b.on, b.on ? b.reason : null]);
      if (!r.rowCount) throw notFound("We can’t change that account.");
      if (b.on) await c.query("delete from sessions where user_id = $1", [id]);
      await c.query("insert into audit_log (actor_id, action, target, data) values ($1,$2,$3,$4)", [admin.id, b.on ? "people.blocked" : "people.unblocked", id, b.on ? { reason: b.reason } : {}]);
    });
    return { ok: true };
  });
  app.get("/v1/admin/reviews", async (req): Promise<{ reviews: AdminReview[] }> => {
    await requireAdmin(req);
    return { reviews: await q(pool, `select r.id, b.name "brandName", b.slug "brandSlug", r.rating, r.body, r.reply, r.hidden, r.created_at "createdAt" from reviews r join brands b on b.id = r.brand_id order by r.created_at desc limit 100`) };
  });
  // Who on the team did what. Rows are only ever added.
  app.get("/v1/admin/activity", async (req): Promise<{ entries: AuditEntry[] }> => {
    await requireAdmin(req);
    return { entries: await q(pool, `select l.id::text, u.email who, l.action, l.data detail, l.created_at at,
        coalesce((select name from brands where id::text = l.target), (select b.name || ': ' || o.title from offers o join brands b on b.id = o.brand_id where o.id::text = l.target), (select b.name || ' drop' from drops d join offers o on o.id = d.offer_id join brands b on b.id = o.brand_id where d.id::text = l.target),
          (select 'Withdrawal to ' || upi from payouts where id::text = l.target), (select b.name || ', order ' || m.order_ref from missing_orders m join brands b on b.id = m.brand_id where m.id::text = l.target), (select coalesce(email, phone, 'Deleted account') from users where id::text = l.target), (select b.name || ' review' from reviews r join brands b on b.id = r.brand_id where r.id::text = l.target)) what
      from audit_log l left join users u on u.id = l.actor_id order by l.created_at desc limit 200`) };
  });
}
