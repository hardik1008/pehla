import type { FastifyInstance } from "fastify";
import { BRAND_CHECKS, type AdminBrandProfile, type Profile, type Sharing, type Statement, type StudioCustomers } from "@cashvapas/shared";
import { z } from "zod";
import { requireStaff, requireUser } from "../auth";
import { brandCard } from "../cards";
import { pool, q, tx } from "../db";
import { bad, conflict, notFound } from "../errors";
import { perPerson } from "../fields";
import { emit } from "../events";
import { clearFeedCache } from "../feed-cache";
import { myBrand } from "../team";
import { NewBrand, NewOffer } from "./studio";

const Id = z.object({ id: z.uuid() });
const ITEMS = BRAND_CHECKS.map((c) => c.id) as [string, ...string[]];
export const checksOf = (brandId: string) => q(pool, `select item, checked_at "checkedAt" from brand_checks where brand_id = $1 order by array_position($2::text[], item)`, [brandId, ITEMS]);

export async function profileRoutes(app: FastifyInstance) {
  // ---------- A startup's own details ----------
  /** The name and the website are what we checked, so a new one waits for our team. Everything else changes at once. */
  app.post("/v1/studio/brand/details", perPerson(20), async (req) => {
    const own = await myBrand((await requireUser(req)).id), d = NewBrand.parse(req.body);
    const waiting = await tx(async (c) => {
      const [b] = await q(c, "select * from brands where id = $1 for update", [own.id]);
      if (b.status === "suspended") throw conflict("suspended", "Your startup is suspended, so its details can’t be changed. Write to us from Help.");
      const asked = { ...(d.name !== b.name ? { name: d.name } : {}), ...(d.websiteUrl !== b.website_url ? { websiteUrl: d.websiteUrl } : {}) }, big = Object.keys(asked).length > 0, now = b.status === "review";
      await c.query("update brands set tagline = $2, story = $3, category = $4, palette = $5, name = $6, website_url = $7, asked = $8, asked_at = case when $8::jsonb is null then null when asked = $8::jsonb then asked_at else now() end where id = $1",
        [b.id, d.tagline, d.story, d.category, d.palette, now ? d.name : b.name, now ? d.websiteUrl : b.website_url, big && !now ? JSON.stringify(asked) : null]);
      return big && !now;
    });
    clearFeedCache();
    return { waiting };
  });
  /** A live offer stays live when its founder only adds budget or moves the end date. Anything a shopper was promised is checked again. */
  app.post("/v1/studio/offers/:id", perPerson(20), async (req) => {
    const b = await myBrand((await requireUser(req)).id), { id } = Id.parse(req.params), o = NewOffer.parse(req.body);
    const review = await tx(async (c) => {
      const [x] = await q(c, "select * from offers where id = $1 and brand_id = $2 for update", [id, b.id]);
      if (!x) throw notFound("We can’t find that offer.");
      if (o.budgetPaise <= x.spent_paise) throw bad("budgetPaise", "The budget has to be more than this offer has already spent.");
      const [d] = await q(c, "select min(user_bps) low, max(user_bps) high from drops where offer_id = $1 and status in ('review','approved') and ends_at > now()", [id]);
      if (d.low !== null && o.memberBps >= d.low) throw conflict("drop", "You have a drop coming up that has to beat this rate. Choose a lower rate, or wait until it’s over.");
      if (d.high !== null && d.high + o.sharerBps + x.platform_bps > 9000) throw conflict("drop", "With your upcoming drop, cashback, sharing and fees would add up to more than 90%.");
      const same = x.title === o.title && x.details === o.details && x.landing_url === o.landingUrl && x.coupon === o.coupon && x.public_bps === o.publicBps && x.member_bps === o.memberBps && x.sharer_bps === o.sharerBps && x.order_cap_paise === o.orderCapPaise && x.hold_days === o.holdDays;
      const status = same && x.status !== "rejected" ? x.status : "review";
      await c.query("update offers set title = $2, details = $3, landing_url = $4, coupon = $5, public_bps = $6, member_bps = $7, sharer_bps = $8, order_cap_paise = $9, hold_days = $10, budget_paise = $11, ends_at = $12, status = $13 where id = $1",
        [id, o.title, o.details, o.landingUrl, o.coupon, o.publicBps, o.memberBps, o.sharerBps, o.orderCapPaise, o.holdDays, o.budgetPaise, o.endsAt ?? null, status]);
      return status === "review";
    });
    clearFeedCache();
    return { review };
  });
  /** Customers are numbers here, never names: a founder can see who comes back without learning who they are. */
  app.get("/v1/studio/customers", async (req): Promise<StudioCustomers> => {
    const b = await myBrand((await requireUser(req)).id), p = z.object({ page: z.coerce.number().int().min(0).max(1000).default(0), repeat: z.literal("1").optional() }).parse(req.query);
    const base = "from customers c join lateral (select count(*) orders, sum(v.amount_paise - v.refunded_paise)::bigint spent, max(v.created_at) last from conversions v where v.brand_id = c.brand_id and v.user_id = c.user_id and v.status <> 'reversed') s on s.orders > 0 where c.brand_id = $1";
    const [[t], rows] = await Promise.all([q(pool, `select count(*) total, count(*) filter (where s.orders > 1) repeat ${base}`, [b.id]),
      q(pool, `select c.number, s.orders, s.spent "spentPaise", c.created_at "firstAt", s.last "lastAt" ${base} and ($2::boolean is not true or s.orders > 1) order by s.last desc, c.number limit 26 offset $3`, [b.id, !!p.repeat, p.page * 25])]);
    return { total: t.total, repeat: t.repeat, customers: rows.slice(0, 25) as any, next: rows.length > 25 ? p.page + 1 : null };
  });
  /** One month of a startup's money, read from the ledger, so it always adds up. */
  app.get("/v1/studio/statement", async (req): Promise<Statement> => {
    const b = await myBrand((await requireUser(req)).id), { month } = z.object({ month: z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/, "Choose a month.") }).parse(req.query);
    const [y, m] = month.split("-").map(Number) as [number, number], from = new Date(`${month}-01T00:00:00+05:30`), to = new Date(`${m === 12 ? y + 1 : y}-${String((m % 12) + 1).padStart(2, "0")}-01T00:00:00+05:30`);
    const [[open], rows, [f]] = await Promise.all([
      q(pool, "select coalesce(sum(e.amount_paise), 0)::bigint n from entries e join accounts a on a.id = e.account_id join journals j on j.id = e.journal_id where a.kind = 'brand_funds' and a.owner_id = $1 and j.created_at < $2", [b.id, from]),
      q(pool, `select j.created_at at, split_part(j.ref, ':', 1) kind, e.amount_paise paise, coalesce((select sum(x.amount_paise) from entries x join accounts p on p.id = x.account_id where x.journal_id = j.id and p.kind = 'platform_pending'), 0)::bigint fee, v.external_id ref
        from entries e join accounts a on a.id = e.account_id join journals j on j.id = e.journal_id left join conversions v on split_part(j.ref, ':', 1) in ('order','reverse') and v.id::text = split_part(j.ref, ':', 2)
        where a.kind = 'brand_funds' and a.owner_id = $1 and j.created_at >= $2 and j.created_at < $3 order by j.id limit 5001`, [b.id, from, to]),
      q(pool, "select coalesce(sum(v.platform_paise), 0)::bigint n from conversions v join journals j on j.ref = 'confirm:' || v.id where v.brand_id = $1 and j.created_at >= $2 and j.created_at < $3", [b.id, from, to])]);
    if (rows.length > 5000) throw conflict("too_long", "That month has more than 5,000 lines. Write to us and we’ll send it to you.");
    return { month, brand: b.name, openingPaise: open.n, closingPaise: open.n + rows.reduce((n, r) => n + r.paise, 0), finalFeesPaise: f.n, since: b.created_at, lines: rows.map((r) => ({ at: r.at, kind: r.kind, paise: r.paise, feePaise: r.fee, ref: r.ref })) };
  });

  // ---------- Our team's checks ----------
  app.get("/v1/admin/brands/:id/profile", async (req): Promise<AdminBrandProfile> => {
    await requireStaff(req, "startups");
    const { id } = Id.parse(req.params), [b] = await q(pool, "select name, website_url, asked, asked_at, status_reason, status_at from brands where id = $1", [id]);
    if (!b) throw notFound();
    const [checks, products] = await Promise.all([q(pool, `select k.item, k.note, k.checked_at "checkedAt", u.email by from brand_checks k join users u on u.id = k.checked_by where k.brand_id = $1`, [id]),
      q(pool, `select id, name, about, kind, price_paise "pricePaise", photo, url, available, hidden_reason "hiddenReason" from products where brand_id = $1 and removed_at is null order by created_at desc`, [id])]);
    return { asked: b.asked, askedAt: b.asked_at, statusReason: b.status_reason, statusAt: b.status_at, checks: checks as any, products: products as any };
  });
  app.post("/v1/admin/brands/:id/checks", async (req) => {
    const admin = await requireStaff(req, "startups"), { id } = Id.parse(req.params), d = z.object({ item: z.enum(ITEMS), on: z.boolean(), note: z.string().trim().max(300).default("") }).parse(req.body);
    // Identity numbers don't belong in a note: 12 digits in a row is an Aadhaar number, and the other is a PAN.
    if (/(?:\d[ -]?){12}|\b[A-Z]{5}\d{4}[A-Z]\b/i.test(d.note)) throw bad("note", "Don’t write ID numbers here. Say what you saw and how, such as “Student ID, on a video call”.");
    await tx(async (c) => {
      if (!(await q(c, "select 1 from brands where id = $1 and kind = 'startup' for key share", [id])).length) throw notFound();
      if (d.on) await c.query("insert into brand_checks (brand_id, item, note, checked_by) values ($1,$2,$3,$4) on conflict (brand_id, item) do update set note = excluded.note, checked_by = excluded.checked_by, checked_at = now()", [id, d.item, d.note, admin.id]);
      else await c.query("delete from brand_checks where brand_id = $1 and item = $2", [id, d.item]);
      await c.query("insert into audit_log (actor_id, action, target, data) values ($1,$2,$3,$4)", [admin.id, d.on ? "brand.checked" : "brand.unchecked", id, { item: d.item, ...(d.note ? { note: d.note } : {}) }]);
    });
    return { ok: true };
  });
  app.post("/v1/admin/brands/:id/details", async (req) => {
    const admin = await requireStaff(req, "startups"), { id } = Id.parse(req.params);
    const d = z.discriminatedUnion("approve", [z.object({ approve: z.literal(true), askedAt: z.string().max(40) }), z.object({ approve: z.literal(false), askedAt: z.string().max(40), reason: z.string().trim().min(5, "Say why in a few words. The founder will see it.").max(300) })]).parse(req.body);
    await tx(async (c) => {
      const [b] = await q(c, "select name, owner_id, asked, asked_at from brands where id = $1 for update", [id]);
      if (!b) throw notFound();
      // What was on screen has to be what they say yes to.
      if (!b.asked || b.asked_at.toISOString() !== new Date(d.askedAt).toISOString()) throw conflict("changed", "These details just changed. Look at them again.");
      if (d.approve) {
        await c.query("update brands set name = coalesce(asked->>'name', name), website_url = coalesce(asked->>'websiteUrl', website_url), asked = null, asked_at = null where id = $1", [id]);
        // The link we checked is a different one now.
        if (b.asked.websiteUrl) await c.query("delete from brand_checks where brand_id = $1 and item = 'contact'", [id]);
      } else await c.query("update brands set asked = null, asked_at = null where id = $1", [id]);
      const [log] = await q(c, "insert into audit_log (actor_id, action, target, data) values ($1,$2,$3,$4) returning id", [admin.id, d.approve ? "brand.details" : "brand.details.refused", id, { ...b.asked, ...(d.approve ? {} : { reason: d.reason }) }]);
      await emit(c, "brand.details", String(log.id), b.owner_id, { brand: d.approve ? b.asked.name ?? b.name : b.name, ok: d.approve, why: d.approve ? "" : d.reason });
    });
    clearFeedCache();
    return { ok: true };
  });

  // ---------- A shopper's own pages ----------
  app.get("/v1/profile", async (req): Promise<Profile> => {
    const u = await requireUser(req);
    const [r] = await q(pool, `select (select name from campuses where id = u.campus_id) campus, u.created_at since, (select count(*) from conversions where user_id = u.id and status <> 'reversed') orders, (select count(*) from orders where user_id = u.id and status = 'waiting' and expires_at > now()) waiting,
        (select count(*) from saves where user_id = u.id) saved, (select count(*) from reviews where user_id = u.id and not hidden) reviews, (select count(*) from tickets where user_id = u.id and status <> 'closed') tickets, (select count(*) from tickets where user_id = u.id and status = 'answered') answered,
        (select count(distinct v.brand_id) from conversions v where v.user_id = u.id and v.status <> 'reversed') startups from users u where u.id = $1`, [u.id]);
    return { campus: r.campus, since: r.since, orders: r.orders, waiting: r.waiting, saved: r.saved, reviews: r.reviews, startups: r.startups, tickets: r.tickets, answered: r.answered };
  });
  /** What sharing earned. Friends stay private: only how many, never who or what they bought. */
  app.get("/v1/sharing", async (req): Promise<Sharing> => {
    const u = await requireUser(req);
    const rows = await q(pool, `select b.*, k.visits, coalesce(v.orders, 0) orders, coalesce(v.pending, 0)::bigint pending, coalesce(v.earned, 0)::bigint earned, coalesce(v.undone, 0) undone, (select max(o.sharer_bps) from offers o where o.brand_id = b.id and o.status = 'live') bps
      from (select brand_id, count(*) visits from clicks where sharer_id = $1 group by 1) k join brands b on b.id = k.brand_id
      left join (select brand_id, count(*) filter (where status <> 'reversed') orders, sum(sharer_paise) filter (where status = 'pending') pending, sum(sharer_paise) filter (where status = 'confirmed') earned, count(*) filter (where status = 'reversed') undone from conversions where sharer_id = $1 group by 1) v on v.brand_id = b.id
      order by v.orders desc nulls last, k.visits desc limit 100`, [u.id]), sum = (f: (r: any) => number) => rows.reduce((n, r) => n + f(r), 0);
    return { visits: sum((r) => r.visits), orders: sum((r) => r.orders), pendingPaise: sum((r) => r.pending), earnedPaise: sum((r) => r.earned), startups: rows.map((r) => ({ brand: brandCard(r), open: r.status === "approved", visits: r.visits, orders: r.orders, undone: r.undone, pendingPaise: r.pending, earnedPaise: r.earned, sharerBps: r.bps })) };
  });
}
