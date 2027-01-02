import type { FastifyInstance } from "fastify";
import { staffCan, type AdminMoney, type SystemState, type AdminCampus, type AdminPerson, type AdminQueue, type AdminReview, type AuditEntry } from "@cashvapas/shared";
import { z } from "zod";
import { accountFor, requireStaff, requireStaffConfirmed } from "../auth";
import { config } from "../config";
import { pool, q, tx } from "../db";
import { conflict, notFound } from "../errors";
import { emit } from "../events";
import { sharedBalance } from "../ledger";
import { payoutsPaused } from "../money";
import { payoutsOn, topupsOn } from "../razorpay";
import { settleGift, settlePayout } from "../rewards";
import { approvals, bankDays, decideApproval, looked, payByHand, systemState } from "../safety";
import { decideRisk, listRisk } from "../risk";
import { clearFeedCache } from "../feed-cache";
import { addBrand, addOffer, mayOwn, NewBrand, NewOffer } from "./studio";
const Id = z.object({ id: z.uuid() });
// Banks print the same reference in different ways, and it must only ever be credited once.
const reference = z.string().transform((s) => s.replace(/\s+/g, "").toUpperCase()).pipe(z.string().min(4, "Enter the bank reference.").max(80));

export async function adminRoutes(app: FastifyInstance) {
  app.get("/v1/admin/queue", async (req): Promise<AdminQueue> => {
    const me = await requireStaff(req, "any"), money = staffCan(me.staff, "money");
    const [brands, offers, payouts, revenuePaise, drops, [dead], missing, alerts, paused, [deals], gifts, [counts], changes] = await Promise.all([
      q(pool, `select b.id, b.slug, b.name, b.tagline, b.story, b.category, b.palette, b.website_url "websiteUrl", b.status, coalesce(u.email, u.phone) "ownerEmail", coalesce(a.balance_paise,0) "fundsPaise", b.kind, b.credit_paise "creditPaise", b.reward, b.in_app "inApp", (select o.public_bps from offers o where o.brand_id = b.id and b.kind = 'partner' limit 1) "publicBps", (select o.public_bps + o.platform_bps from offers o where o.brand_id = b.id and b.kind = 'partner' limit 1) "commissionBps", (select x.status from connections x where x.brand_id = b.id) connection, (select x.problem from connections x where x.brand_id = b.id) problem
        from brands b left join users u on u.id = b.owner_id left join accounts a on a.kind = 'brand_funds' and a.owner_id = b.id order by (b.status = 'review') desc, b.created_at desc limit 200`),
      q(pool, `select o.id, o.title, b.name "brandName", o.landing_url "landingUrl", o.details, o.min_order_paise "minOrderPaise", o.flat_paise "flatPaise", o.starts_at "startsAt", (select coalesce(array_agg(p.name order by p.name), '{}') from products p where p.id = any(o.product_ids)) items, o.member_bps "memberBps", o.public_bps "publicBps", o.sharer_bps "sharerBps", o.budget_paise "budgetPaise" from offers o join brands b on b.id = o.brand_id where o.status = 'review' order by o.created_at limit 100`),
      q(pool, `select p.id, p.amount_paise "amountPaise", p.upi, p.status, p.created_at "createdAt", coalesce(u.email, u.phone, 'Deleted account') email, p.stage, p.flags, p.problem from payouts p join users u on u.id = p.user_id where p.status = 'requested' order by (p.stage in ('review','stuck')) desc, p.created_at limit 100`),
      sharedBalance(pool, "platform_revenue"),
      q(pool, `select d.id, b.name "brandName", o.title "offerTitle", d.user_bps bps, d.slots, d.starts_at "startsAt", d.ends_at "endsAt", coalesce(a.balance_paise,0) "fundsPaise",
        (d.slots * o.order_cap_paise * (d.user_bps + o.sharer_bps + o.platform_bps) / 10000)::bigint "maxCostPaise"
        from drops d join offers o on o.id = d.offer_id join brands b on b.id = o.brand_id left join accounts a on a.kind = 'brand_funds' and a.owner_id = b.id where d.status = 'review' and d.ends_at > now() order by d.starts_at limit 100`),
      q(pool, "select (select count(*) from deliveries where status = 'dead') + (select count(*) from push_deliveries where status = 'dead' and next_at > now() - interval '7 days') n"),
      q(pool, `select m.id, b.name "brandName", coalesce(v.external_id, m.order_ref) "orderRef", m.amount_paise "amountPaise", m.reason, m.created_at "createdAt", k.created_at "clickedAt", m.payment_ref "paymentRef", m.note, m.unanswered, (select w.email from users w where w.id = m.owner_id) owner, m.owner_id is not distinct from $1::uuid mine, k.id "orderId", k.in_person "atStall", v.status "orderStatus", v.amount_paise "orderPaise", (select count(*) from missing_orders p where p.user_id = m.user_id) reports from missing_orders m join brands b on b.id = m.brand_id join clicks k on k.id = m.click_id left join conversions v on v.id = m.conversion_id where m.status = 'escalated' order by m.created_at limit 100`, [me.id]),
      q(pool, `select key, title, detail, times, first_at "firstAt", last_at "lastAt" from alerts where resolved_at is null order by last_at desc limit 50`),
      payoutsPaused(),
      q(pool, "select count(*) n from deals where status = 'review' and channel_id is null"),
      q(pool, `select g.id, g.shop, g.amount_paise "amountPaise", g.created_at "createdAt", coalesce(u.email, u.phone, 'Deleted account') email from gift_cards g join users u on u.id = g.user_id where g.status = 'requested' order by g.created_at limit 100`),
      q(pool, "select (select count(*) from tickets where status = 'open') tickets, (select count(*) from approvals where status = 'waiting') approvals, (select count(*) from takeouts t where status = 'requested' and not exists (select 1 from approvals a where a.target = t.id and a.status = 'waiting')) takeouts, (select count(*) from risk_flags where status = 'open') risks"),
      q(pool, `select id, name, website_url "websiteUrl", asked, asked_at "askedAt" from brands where asked is not null and $1 order by asked_at limit 100`, [staffCan(me.staff, "startups")]),
    ]);
    // People's withdrawals and our own earnings only go to those who handle money.
    return { brands, offers, payouts: money ? payouts : [], revenuePaise: money ? revenuePaise : 0, drops, deadDeliveries: dead.n, missing, alerts, risks: staffCan(me.staff, "support") ? counts.risks : 0, tickets: staffCan(me.staff, "support") ? counts.tickets : 0, approvals: money ? counts.approvals + counts.takeouts : 0, changes, deals: deals.n, gifts: money ? gifts : [], payoutMode: !payoutsOn ? "manual" : paused ? "paused" : "auto" };
  });
  /** Every decision on a startup. Anything but a yes needs a reason, and the owner is told it. Suspending also stops its sales and holds its cashback. */
  app.post("/v1/admin/brands/:id/status", async (req) => {
    const admin = await requireStaff(req, "startups"), { id } = Id.parse(req.params);
    const b = z.discriminatedUnion("status", [z.object({ status: z.literal("approved") }), z.object({ status: z.enum(["suspended", "changes", "rejected"]), reason: z.string().trim().min(5, "Say why in a few words. The founder will see it.").max(300) })]).parse(req.body), reason = b.status === "approved" ? null : b.reason;
    await tx(async (c) => {
      const [r] = await q(c, "select name, owner_id, status from brands where id = $1 for update", [id]);
      if (!r) throw notFound();
      if (r.status === b.status) return;
      // Once shoppers have bought from it, saying no means suspending it, which looks after their cashback.
      if ((b.status === "changes" && r.status !== "review") || (b.status === "rejected" && !["review", "changes"].includes(r.status))) throw conflict("not_allowed", "This startup was already decided. Suspend it instead.");
      await c.query("update brands set status = $2, status_reason = $3, status_at = now() where id = $1", [id, b.status, reason]);
      const [log] = await q(c, "insert into audit_log (actor_id, action, target, data) values ($1,$2,$3,$4) returning id", [admin.id, `brands.${b.status}`, id, reason ? { reason } : {}]);
      if (reason) await emit(c, b.status === "suspended" ? "brand.suspended" : b.status === "changes" ? "brand.changes" : "brand.rejected", String(log.id), r.owner_id, { brand: r.name, why: reason }); else await emit(c, "brand.approved", String(log.id), r.owner_id, { brand: r.name });
    });
    clearFeedCache();
    return { ok: true };
  });
  const setStatus = (table: "offers" | "drops", allowed: [string, ...string[]]) => async (req: any) => {
    const admin = await requireStaff(req, "startups"), { id } = Id.parse(req.params), { status, reason } = z.object({ status: z.enum(allowed), reason: z.string().trim().min(5, "Say why in a few words. The founder will see it.").max(300).optional() }).refine((d) => !["rejected", "cancelled"].includes(d.status) || d.reason, { path: ["reason"], message: "Say why in a few words. The founder will see it." }).parse(req.body);
    if (table === "offers" && status === "live" && !(await q(pool, "select 1 from offers o join connections x on x.brand_id = o.brand_id where o.id = $1 and x.status <> 'setup'", [id])).length) throw conflict("not_connected", "This store hasn’t passed its connection test yet.");
    await tx(async (c) => {
      const [r] = await q(c, `update ${table} set status = $2, status_reason = $3 where id = $1 and status not in ('draft','archived') returning id`, [id, status, reason ?? null]);
      if (!r) throw notFound();
      const [log] = await q(c, "insert into audit_log (actor_id, action, target, data) values ($1,$2,$3,$4) returning id", [admin.id, `${table}.${status}`, id, reason ? { reason } : {}]);
      if (table === "offers") { const [o] = await q(c, "select o.title, b.name, b.owner_id from offers o join brands b on b.id = o.brand_id where o.id = $1", [id]); await emit(c, "offer.decided", String(log.id), o.owner_id, { brand: o.name, offer: o.title, ok: status === "live", why: reason }); }
      if (table === "drops" && status === "approved") {
        const [d] = await q(c, "select d.*, b.name, b.slug, b.id brand_id from drops d join offers o on o.id = d.offer_id join brands b on b.id = o.brand_id where d.id = $1", [id]);
        for (const s of await q(c, "select user_id from saves where brand_id = $1", [d.brand_id])) await emit(c, "drop.new", `${id}:${s.user_id}`, s.user_id, { brand: d.name, slug: d.slug, bps: d.user_bps, slots: d.slots, startsAt: d.starts_at.toISOString() });
      }
    }).catch((e) => { if (e.code === "23P01") throw conflict("overlap", "This offer has another drop at that time."); throw e; });
    clearFeedCache();
    return { ok: true };
  };
  /** A startup we signed up in person. It's theirs once they sign in with this email, and it stays hidden until its store passes the test. */
  app.post("/v1/admin/startups", async (req) => {
    const admin = await requireStaff(req, "startups");
    const p = z.object({ email: z.string().trim().toLowerCase().pipe(z.email("Enter the founder’s email.").max(200)), brand: NewBrand, offer: NewOffer, funds: z.object({ amountPaise: z.number().int().positive().max(1e10), reference }).nullish() }).parse(req.body);
    if (p.funds) await requireStaffConfirmed(req, "money");
    const made = await tx(async (c) => {
      const owner = await accountFor(c, p.email);
      await mayOwn(c, owner);
      const b = await addBrand(c, owner, p.brand, "approved");
      if (!b) throw conflict("exists", "That person already has a startup on Cashvapas.");
      await addOffer(c, b.id, p.offer, "live");
      await c.query("insert into audit_log (actor_id, action, target) values ($1,'brand.add',$2)", [admin.id, b.id]);
      if (p.funds) await payByHand(c, "brand.fund", b.id, p.funds.amountPaise, { reference: p.funds.reference }, admin.id);
      await emit(c, "brand.added", b.id, owner, { brand: p.brand.name });
      return b;
    });
    clearFeedCache();
    return made;
  });
  app.post("/v1/admin/offers/:id/status", setStatus("offers", ["live", "rejected"]));
  app.post("/v1/admin/drops/:id/status", setStatus("drops", ["approved", "rejected", "cancelled"]));
  app.post("/v1/admin/brands/:id/funds", async (req) => {
    const admin = await requireStaffConfirmed(req, "money"), { id } = Id.parse(req.params);
    const b = z.object({ amountPaise: z.number().int().positive().max(1e10), reference }).parse(req.body);
    const r = await tx((c) => payByHand(c, "brand.fund", id, b.amountPaise, { reference: b.reference }, admin.id));
    clearFeedCache();
    return r;
  });
  app.post("/v1/admin/payouts/:id/settle", async (req) => {
    const admin = await requireStaffConfirmed(req, "money"), { id } = Id.parse(req.params);
    const b = z.union([z.object({ status: z.enum(["paid", "failed"]), reference }), z.object({ status: z.literal("send"), reference: z.string().max(80).default("") })]).parse(req.body);
    if (b.status === "send") { await settlePayout(id, b.status, b.reference, admin.id); return { waiting: false }; }
    return tx(async (c) => { const [p] = await q(c, "select amount_paise, status, stage from payouts where id = $1", [id]); if (!p) throw notFound(); if (p.status !== "requested") throw conflict("settled", "This withdrawal was already settled."); if (p.stage === "queued" || p.stage === "sent") throw conflict("sending", "This one is already being sent automatically."); return payByHand(c, "payout.settle", id, p.amount_paise, b, admin.id); });
  });
  // ---------- Startups taking unused money out ----------
  app.post("/v1/admin/takeouts/:id/settle", async (req) => {
    const admin = await requireStaffConfirmed(req, "money"), { id } = Id.parse(req.params);
    const b = z.discriminatedUnion("status", [z.object({ status: z.literal("paid"), reference }), z.object({ status: z.literal("failed"), reference: z.string().trim().min(5, "Say why in a few words. The founder will see it.").max(200) })]).parse(req.body);
    return tx(async (c) => { const [t] = await q(c, "select amount_paise, status from takeouts where id = $1", [id]); if (!t) throw notFound(); if (t.status !== "requested") throw conflict("settled", "This was already settled."); return payByHand(c, "takeout.settle", id, t.amount_paise, b, admin.id); });
  });
  app.get("/v1/admin/money", async (req): Promise<AdminMoney> => {
    const me = await requireStaff(req, "money");
    return { approvals: await approvals(me.id), secondPersonFromPaise: config.SECOND_PERSON_FROM_PAISE, bankDays: await bankDays(), bankOn: topupsOn,
      takeouts: await q(pool, `select t.id, b.name "brandName", b.id "brandId", t.amount_paise "amountPaise", t.upi, t.created_at "createdAt", exists (select 1 from approvals a where a.target = t.id and a.status = 'waiting') asked from takeouts t join brands b on b.id = t.brand_id where t.status = 'requested' order by t.created_at limit 100`) };
  });
  app.post("/v1/admin/approvals/:id", async (req) => { const me = await requireStaffConfirmed(req, "money"); await decideApproval(Id.parse(req.params).id, z.object({ approve: z.boolean() }).parse(req.body).approve, me.id); return { ok: true }; });
  app.get("/v1/admin/system", async (req): Promise<SystemState> => { await requireStaff(req, "settings"); const { JOBS } = await import("../worker"); return systemState(JOBS.map(([n, s]) => [n, s])); });

  app.post("/v1/admin/gifts/:id/settle", async (req) => {
    const admin = await requireStaffConfirmed(req, "money"), { id } = Id.parse(req.params);
    await settleGift(id, z.discriminatedUnion("status", [z.object({ status: z.literal("sent"), code: z.string().trim().min(6, "Enter the gift card’s code.").max(200) }), z.object({ status: z.literal("failed"), note: z.string().trim().min(5, "Say why in a few words. The shopper will see it.").max(200) })]).parse(req.body), admin.id);
    return { ok: true };
  });

  /** The brake: nothing leaves automatically until someone lets it go again. */
  app.post("/v1/admin/payouts/pause", async (req) => {
    const admin = await requireStaffConfirmed(req, "money"), { on } = z.object({ on: z.boolean() }).parse(req.body);
    await tx(async (c) => {
      await c.query("insert into settings values ('payouts_paused', $1) on conflict (key) do update set value = excluded.value", [JSON.stringify(on)]);
      await c.query("insert into audit_log (actor_id, action, target) values ($1,$2,'payouts')", [admin.id, on ? "payouts.paused" : "payouts.resumed"]);
    });
    return { ok: true };
  });
  app.post("/v1/admin/alerts/resolve", async (req) => {
    const admin = await requireStaff(req, "support"), { key } = z.object({ key: z.string().max(300) }).parse(req.body);
    await tx(async (c) => { if ((await c.query("update alerts set resolved_at = now() where key = $1 and resolved_at is null", [key])).rowCount) await c.query("insert into audit_log (actor_id, action, target) values ($1,'alerts.resolved',$2)", [admin.id, key]); });
    return { ok: true };
  });

  // ---------- Campuses ----------
  app.get("/v1/admin/campuses", async (req): Promise<{ campuses: AdminCampus[] }> => {
    await requireStaff(req, "settings");
    return { campuses: await q(pool, `select c.id, c.slug, c.name, c.city, (select coalesce(array_agg(domain order by domain), '{}') from campus_domains d where d.campus_id = c.id) domains, (select count(*) from users u where u.campus_id = c.id and u.deleted_at is null) people,
      (select count(*) from brands b where b.campus_id = c.id and b.status = 'approved') startups from campuses c order by c.created_at`) };
  });
  // Anyone can open an address on these, so they prove nothing about a campus.
  const OPEN = new Set(["gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "yahoo.com", "yahoo.co.in", "yahoo.in", "rediffmail.com", "icloud.com", "me.com", "proton.me", "protonmail.com", "zoho.com", "zohomail.in", "aol.com", "mail.com"]);
  app.post("/v1/admin/campuses", async (req) => {
    const admin = await requireStaff(req, "settings");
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
    const me = await requireStaff(req, "support");
    const s = z.object({ q: z.string().trim().min(3, "Type at least three characters.").max(120) }).parse(req.query).q.toLowerCase(), like = `${s.replace(/[\\%_]/g, "\\$&")}%`, digits = s.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
    const people = await q<AdminPerson>(pool, `select u.id, u.email, u.phone, case when u.staff is not null or u.email = any($3) then 'admin' else 'user' end as role, u.is_member "isMember", u.created_at "createdAt", u.blocked_at "blockedAt", u.block_reason "blockReason",
        coalesce((select balance_paise from accounts where kind = 'user_available' and owner_id = u.id),0) "availablePaise", coalesce((select balance_paise from accounts where kind = 'user_pending' and owner_id = u.id),0) "pendingPaise",
        (select count(*) from conversions v where v.user_id = u.id and v.status <> 'reversed') orders, (select count(*) from conversions v where v.user_id = u.id and v.status = 'reversed') returned,
        (select count(*) from missing_orders m where m.user_id = u.id) reports, coalesce((select name from brands b where b.owner_id = u.id limit 1), (select b.name from brand_members m join brands b on b.id = m.brand_id where m.user_id = u.id)) brand
      from users u where u.deleted_at is null and (u.email like $1 or ($2 <> '' and u.phone like $2)) order by u.created_at desc limit 20`, [like, digits.length >= 3 ? `+91${digits}%` : "", config.ADMIN_EMAILS]);
    await looked(pool, me.id, "people.viewed", people.map((p) => p.id));
    return { people };
  });
  app.post("/v1/admin/people/:id/block", async (req) => {
    const admin = await requireStaffConfirmed(req, "people"), { id } = Id.parse(req.params);
    const b = z.discriminatedUnion("on", [z.object({ on: z.literal(true), reason: z.string().trim().min(5, "Say why in a few words.").max(300) }), z.object({ on: z.literal(false) })]).parse(req.body);
    if (id === admin.id) throw conflict("self", "You can’t block yourself.");
    await tx(async (c) => {
      const r = await c.query("update users set blocked_at = case when $2 then now() end, block_reason = $3 where id = $1 and deleted_at is null and staff is null and (email is null or email <> all($4))", [id, b.on, b.on ? b.reason : null, config.ADMIN_EMAILS]);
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
  // ---------- Patterns to look at ----------
  app.get("/v1/admin/risk", async (req) => { const me = await requireStaff(req, "support"); return listRisk(me.id, z.object({ show: z.enum(["open", "decided"]).default("open") }).parse(req.query).show); });
  app.post("/v1/admin/risk/:id", async (req) => {
    const me = await requireStaff(req, "support"), words = z.string().trim().min(5, "Say what you found in a few words.").max(300);
    await decideRisk(me.id, Id.parse(req.params).id, z.object({ status: z.enum(["cleared", "acted"]), note: words, tell: words.optional() }).parse(req.body));
    return { ok: true };
  });
  app.get("/v1/admin/reviews", async (req): Promise<{ reviews: AdminReview[] }> => {
    await requireStaff(req, "support");
    return { reviews: await q(pool, `select r.id, b.name "brandName", b.slug "brandSlug", r.rating, r.body, r.reply, r.hidden, r.created_at "createdAt" from reviews r join brands b on b.id = r.brand_id order by r.created_at desc limit 100`) };
  });
  // Who on the team did what. Rows are only ever added.
  app.get("/v1/admin/activity", async (req): Promise<{ entries: AuditEntry[] }> => {
    await requireStaff(req, "activity");
    return { entries: await q(pool, `select l.id::text, u.email who, l.action, l.data detail, l.created_at at,
        coalesce((select name from brands where id::text = l.target), (select b.name || ': ' || o.title from offers o join brands b on b.id = o.brand_id where o.id::text = l.target), (select b.name || ' drop' from drops d join offers o on o.id = d.offer_id join brands b on b.id = o.brand_id where d.id::text = l.target),
          (select 'Withdrawal to ' || upi from payouts where id::text = l.target), (select 'Message from ' || coalesce(x.email, x.phone, 'a deleted account') from tickets t join users x on x.id = t.user_id where t.id::text = l.target), (select b.name || ', money back' from takeouts t join brands b on b.id = t.brand_id where t.id::text = l.target), (select g.shop || ' gift card' from gift_cards g where g.id::text = l.target), (select b.name || ', order ' || m.order_ref from missing_orders m join brands b on b.id = m.brand_id where m.id::text = l.target), (select coalesce(email, phone, 'Deleted account') from users where id::text = l.target), (select b.name || ' review' from reviews r join brands b on b.id = r.brand_id where r.id::text = l.target), (select name from campuses where id::text = l.target), (select title from deals where id::text = l.target), (select title from deal_channels where id::text = l.target)) what
      from audit_log l left join users u on u.id = l.actor_id order by l.created_at desc limit 200`) };
  });
}
