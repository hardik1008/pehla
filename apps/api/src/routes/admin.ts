import type { FastifyInstance } from "fastify";
import type { AdminCampus, AdminPerson, AdminQueue, AdminReview, AuditEntry } from "@cashvapas/shared";
import { z } from "zod";
import { requireAdmin, requireAdminConfirmed } from "../auth";
import { pool, q, tx } from "../db";
import { conflict, notFound } from "../errors";
import { emit } from "../events";
import { sharedBalance } from "../ledger";
import { payoutsPaused } from "../money";
import { payoutsOn } from "../razorpay";
import { fundBrand, settleGift, settlePayout } from "../rewards";
import { clearFeedCache } from "../feed-cache";
const Id = z.object({ id: z.uuid() });
// Banks print the same reference in different ways, and it must only ever be credited once.
const reference = z.string().transform((s) => s.replace(/\s+/g, "").toUpperCase()).pipe(z.string().min(4, "Enter the bank reference.").max(80));

export async function adminRoutes(app: FastifyInstance) {
  app.get("/v1/admin/queue", async (req): Promise<AdminQueue> => {
    await requireAdmin(req);
    const [brands, offers, payouts, revenuePaise, drops, [dead], missing, alerts, paused, [deals], gifts] = await Promise.all([
      q(pool, `select b.id, b.slug, b.name, b.tagline, b.story, b.category, b.palette, b.website_url "websiteUrl", b.status, coalesce(u.email, u.phone) "ownerEmail", coalesce(a.balance_paise,0) "fundsPaise", b.kind, b.credit_paise "creditPaise", b.reward, b.in_app "inApp", (select o.public_bps from offers o where o.brand_id = b.id and b.kind = 'partner' limit 1) "publicBps", (select o.public_bps + o.platform_bps from offers o where o.brand_id = b.id and b.kind = 'partner' limit 1) "commissionBps", (select x.status from connections x where x.brand_id = b.id) connection, (select x.problem from connections x where x.brand_id = b.id) problem
        from brands b left join users u on u.id = b.owner_id left join accounts a on a.kind = 'brand_funds' and a.owner_id = b.id order by (b.status = 'review') desc, b.created_at desc limit 200`),
      q(pool, `select o.id, o.title, b.name "brandName", o.landing_url "landingUrl", o.member_bps "memberBps", o.public_bps "publicBps", o.sharer_bps "sharerBps", o.budget_paise "budgetPaise" from offers o join brands b on b.id = o.brand_id where o.status = 'review' order by o.created_at limit 100`),
      q(pool, `select p.id, p.amount_paise "amountPaise", p.upi, p.status, p.created_at "createdAt", coalesce(u.email, u.phone, 'Deleted account') email, p.stage, p.flags, p.problem from payouts p join users u on u.id = p.user_id where p.status = 'requested' order by (p.stage in ('review','stuck')) desc, p.created_at limit 100`),
      sharedBalance(pool, "platform_revenue"),
      q(pool, `select d.id, b.name "brandName", o.title "offerTitle", d.user_bps bps, d.slots, d.starts_at "startsAt", d.ends_at "endsAt", coalesce(a.balance_paise,0) "fundsPaise",
        (d.slots * o.order_cap_paise * (d.user_bps + o.sharer_bps + o.platform_bps) / 10000)::bigint "maxCostPaise"
        from drops d join offers o on o.id = d.offer_id join brands b on b.id = o.brand_id left join accounts a on a.kind = 'brand_funds' and a.owner_id = b.id where d.status = 'review' and d.ends_at > now() order by d.starts_at limit 100`),
      q(pool, "select (select count(*) from deliveries where status = 'dead') + (select count(*) from push_deliveries where status = 'dead' and next_at > now() - interval '7 days') n"),
      q(pool, `select m.id, b.name "brandName", coalesce(v.external_id, m.order_ref) "orderRef", m.amount_paise "amountPaise", m.reason, m.created_at "createdAt", k.created_at "clickedAt", m.payment_ref "paymentRef", m.note, v.status "orderStatus", v.amount_paise "orderPaise", (select count(*) from missing_orders p where p.user_id = m.user_id) reports from missing_orders m join brands b on b.id = m.brand_id join clicks k on k.id = m.click_id left join conversions v on v.id = m.conversion_id where m.status = 'escalated' order by m.created_at limit 100`),
      q(pool, `select key, title, detail, times, first_at "firstAt", last_at "lastAt" from alerts where resolved_at is null order by last_at desc limit 50`),
      payoutsPaused(),
      q(pool, "select (select count(*) from deals where status = 'review') + (select count(*) from deal_channels where status = 'waiting') n"),
      q(pool, `select g.id, g.shop, g.amount_paise "amountPaise", g.created_at "createdAt", coalesce(u.email, u.phone, 'Deleted account') email from gift_cards g join users u on u.id = g.user_id where g.status = 'requested' order by g.created_at limit 100`),
    ]);
    return { brands, offers, payouts, revenuePaise, drops, deadDeliveries: dead.n, missing, alerts, deals: deals.n, gifts, payoutMode: !payoutsOn ? "manual" : paused ? "paused" : "auto" };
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
    const b = z.union([z.object({ status: z.enum(["paid", "failed"]), reference }), z.object({ status: z.literal("send"), reference: z.string().max(80).default("") })]).parse(req.body);
    await settlePayout(id, b.status, b.reference, admin.id);
    return { ok: true };
  });

  app.post("/v1/admin/gifts/:id/settle", async (req) => {
    const admin = await requireAdminConfirmed(req), { id } = Id.parse(req.params);
    await settleGift(id, z.discriminatedUnion("status", [z.object({ status: z.literal("sent"), code: z.string().trim().min(6, "Enter the gift card’s code.").max(200) }), z.object({ status: z.literal("failed"), note: z.string().trim().min(5, "Say why in a few words. The shopper will see it.").max(200) })]).parse(req.body), admin.id);
    return { ok: true };
  });

  /** The brake: nothing leaves automatically until someone lets it go again. */
  app.post("/v1/admin/payouts/pause", async (req) => {
    const admin = await requireAdminConfirmed(req), { on } = z.object({ on: z.boolean() }).parse(req.body);
    await tx(async (c) => {
      await c.query("insert into settings values ('payouts_paused', $1) on conflict (key) do update set value = excluded.value", [JSON.stringify(on)]);
      await c.query("insert into audit_log (actor_id, action, target) values ($1,$2,'payouts')", [admin.id, on ? "payouts.paused" : "payouts.resumed"]);
    });
    return { ok: true };
  });
  app.post("/v1/admin/alerts/resolve", async (req) => {
    const admin = await requireAdmin(req), { key } = z.object({ key: z.string().max(300) }).parse(req.body);
    await tx(async (c) => { if ((await c.query("update alerts set resolved_at = now() where key = $1 and resolved_at is null", [key])).rowCount) await c.query("insert into audit_log (actor_id, action, target) values ($1,'alerts.resolved',$2)", [admin.id, key]); });
    return { ok: true };
  });

  // ---------- Campuses ----------
  app.get("/v1/admin/campuses", async (req): Promise<{ campuses: AdminCampus[] }> => {
    await requireAdmin(req);
    return { campuses: await q(pool, `select c.id, c.slug, c.name, c.city, (select coalesce(array_agg(domain order by domain), '{}') from campus_domains d where d.campus_id = c.id) domains, (select count(*) from users u where u.campus_id = c.id and u.deleted_at is null) people,
      (select count(*) from brands b where b.campus_id = c.id and b.status = 'approved') startups from campuses c order by c.created_at`) };
  });
  // Anyone can open an address on these, so they prove nothing about a campus.
  const OPEN = new Set(["gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "yahoo.com", "yahoo.co.in", "yahoo.in", "rediffmail.com", "icloud.com", "me.com", "proton.me", "protonmail.com", "zoho.com", "zohomail.in", "aol.com", "mail.com"]);
  app.post("/v1/admin/campuses", async (req) => {
    const admin = await requireAdmin(req);
    const b = z.object({ name: z.string().trim().min(2, "Enter the campus name.").max(80), city: z.string().trim().min(2, "Enter the city.").max(60),
      domains: z.array(z.string().trim().toLowerCase().transform((s) => s.replace(/^@/, "")).pipe(z.string().regex(/^([a-z0-9-]+\.)+[a-z]{2,}$/, "Enter an email domain like campus.edu.in."))).min(1, "Add at least one email domain.").max(10) }).parse(req.body);
    const open = b.domains.find((d) => OPEN.has(d));
    if (open) throw conflict("open_domain", `Anyone can get an address on ${open}, so it can’t belong to a campus.`);
    const base = b.name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "campus";
    const id = await tx(async (c) => {
      const [r] = await q(c, "insert into campuses (slug, name, city) values ($1,$2,$3) on conflict (slug) do nothing returning id", [base, b.name, b.city]);
      if (!r) throw conflict("exists", "That campus is already here.");
      await c.query("insert into campus_domains (domain, campus_id) select distinct d, $2::uuid from unnest($1::text[]) d", [b.domains, r.id]);
      // People who joined before their campus did.
      await c.query("update users set campus_id = $2, is_member = true where split_part(email, '@', 2) = any($1)", [b.domains, r.id]);
      await c.query("update brands set campus_id = $1 where owner_id in (select id from users where campus_id = $1)", [r.id]);
      await c.query("insert into audit_log (actor_id, action, target, data) values ($1,'campuses.added',$2,$3)", [admin.id, r.id, { domains: b.domains }]);
      return r.id;
    }).catch((e) => { if (e.code === "23505") throw conflict("domain", "One of those domains already belongs to another campus."); throw e; });
    clearFeedCache();
    return { id };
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
      if (b.on) {
        await c.query("delete from sessions where user_id = $1", [id]);
        // Money that hasn't left yet waits for a person. Once tried, it may already be on its way.
        await c.query("update payouts set stage = 'review', flags = array_append(flags, 'blocked') where user_id = $1 and status = 'requested' and stage = 'queued' and attempts = 0", [id]);
      }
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
          (select 'Withdrawal to ' || upi from payouts where id::text = l.target), (select g.shop || ' gift card' from gift_cards g where g.id::text = l.target), (select b.name || ', order ' || m.order_ref from missing_orders m join brands b on b.id = m.brand_id where m.id::text = l.target), (select coalesce(email, phone, 'Deleted account') from users where id::text = l.target), (select b.name || ' review' from reviews r join brands b on b.id = r.brand_id where r.id::text = l.target), (select name from campuses where id::text = l.target), (select title from deals where id::text = l.target), (select title from deal_channels where id::text = l.target)) what
      from audit_log l left join users u on u.id = l.actor_id order by l.created_at desc limit 200`) };
  });
}
