import type { FastifyInstance } from "fastify";
import type { Studio, StudioDrop, Topup } from "@cashvapas/shared";
import { z } from "zod";
import { requireUser } from "../auth";
import { config, isProd } from "../config";
import { token } from "../crypto";
import { pool, q, tx } from "../db";
import { bad, conflict, notFound } from "../errors";
import { balance } from "../ledger";
import { checkTopup, promote, startTopup } from "../money";
import { PayError, topupsOn } from "../razorpay";
import { perPerson } from "./user";
import { categoryId } from "./public";
import { clearFeedCache } from "../feed-cache";

export const link = z.string().trim().max(500).refine((s) => { try { const u = new URL(s); return u.protocol === "https:" || (!isProd && u.protocol === "http:"); } catch { return false; } }, "Enter a full link that starts with https://");
const text = (min: number, max: number, what: string) => z.string().trim().min(min, `${what} is too short.`).max(max, `${what} can be at most ${max} characters.`);
const bps = (what: string, min = 0) => z.number().int().min(min, `${what} must be at least ${min / 100}%.`).max(7000, `${what} can be at most 70%.`);

const NewBrand = z.object({ name: text(2, 40, "The name"), tagline: text(5, 80, "The one-line pitch"), story: z.string().trim().max(1500).default(""), category: categoryId, palette: z.number().int().min(0).max(5), websiteUrl: link });
const NewOffer = z.object({
  title: text(5, 80, "The title"), details: z.string().trim().max(600).default(""), landingUrl: link,
  coupon: z.string().trim().max(30).nullish().transform((s) => s || null),
  publicBps: bps("Cashback", 100), memberBps: bps("The campus rate", 100), sharerBps: bps("The sharing reward"),
  orderCapPaise: z.number().int().min(100_00).max(1e9), holdDays: z.number().int().min(0).max(90), budgetPaise: z.number().int().min(500_00, "The budget must be at least ₹500.").max(1e10),
  endsAt: z.iso.datetime().nullish(),
}).refine((o) => o.memberBps >= o.publicBps, "The campus rate can't be lower than the public rate.")
  .refine((o) => o.memberBps + o.sharerBps + config.platformBps <= 9000, `Cashback, sharing and our ${config.platformBps / 100}% fee can’t add up to more than 90%.`)
  .refine((o) => !o.endsAt || Date.parse(o.endsAt) > Date.now(), "The end date has passed.");

const pricing = { feeBps: config.platformBps, promoDayPaise: config.PROMO_DAY_PAISE, promoPlaces: config.PROMO_PLACES, topups: topupsOn };
const NewDrop = z.object({ offerId: z.uuid(), bps: bps("Drop cashback", 100), slots: z.number().int().min(5, "Offer at least 5 places.").max(1000, "Offer at most 1,000 places."), startsAt: z.iso.datetime().transform((s) => new Date(s)), endsAt: z.iso.datetime().transform((s) => new Date(s)) })
  .refine((d) => +d.startsAt > Date.now() - 60_000, "The start time has passed.")
  .refine((d) => { const h = (+d.endsAt - +d.startsAt) / 3600_000; return h >= 0.25 && h <= 168; }, "A drop lasts between 15 minutes and 7 days.");

export async function myBrand(userId: string) {
  const [b] = await q(pool, "select * from brands where owner_id = $1", [userId]);
  if (!b) throw notFound("Set up your startup first.");
  return b;
}

export async function studioRoutes(app: FastifyInstance) {
  app.get("/v1/studio", async (req): Promise<Studio> => {
    const u = await requireUser(req);
    const [b] = await q(pool, "select * from brands where owner_id = $1", [u.id]);
    if (!b) return { brand: null, offers: [], daily: [], drops: [], missing: 0, promotions: [], pricing };
    const [fundsPaise, offers, daily, drops, [m], promotions] = await Promise.all([
      balance(pool, "brand_funds", b.id),
      q(pool, `select o.id, o.title, o.details, o.public_bps "publicBps", o.member_bps "memberBps", o.sharer_bps "sharerBps", o.order_cap_paise "orderCapPaise", o.hold_days "holdDays", o.ends_at "endsAt", o.coupon,
          o.status, o.landing_url "landingUrl", o.budget_paise "budgetPaise", o.spent_paise "spentPaise",
          (select count(*) from clicks k where k.offer_id = o.id) clicks,
          (select count(*) from conversions v where v.offer_id = o.id and v.status <> 'reversed') orders,
          (select coalesce(sum(amount_paise),0)::bigint from conversions v where v.offer_id = o.id and v.status <> 'reversed') "salesPaise"
        from offers o where o.brand_id = $1 order by o.created_at desc`, [b.id]),
      q(pool, `select to_char(g.d, 'YYYY-MM-DD') as day, coalesce(k.n,0) clicks, coalesce(v.n,0) orders, coalesce(v.s,0)::bigint "salesPaise"
        from generate_series((now() at time zone 'Asia/Kolkata')::date - 29, (now() at time zone 'Asia/Kolkata')::date, interval '1 day') as g(d)
        left join (select (created_at at time zone 'Asia/Kolkata')::date d, count(*) n from clicks where brand_id = $1 and not is_test and created_at > now() - interval '31 days' group by 1) k on k.d = g.d::date
        left join (select (created_at at time zone 'Asia/Kolkata')::date d, count(*) n, sum(amount_paise) s from conversions where brand_id = $1 and status <> 'reversed' and created_at > now() - interval '31 days' group by 1) v on v.d = g.d::date
        order by 1`, [b.id]),
      q<StudioDrop>(pool, `select d.id, o.title "offerTitle", d.user_bps bps, d.slots, d.taken, d.starts_at "startsAt", d.ends_at "endsAt", d.status, (select count(*) from claims c where c.drop_id = d.id and c.status = 'ordered') orders,
        (select count(*) from drop_reminders r where r.drop_id = d.id) reminders from drops d join offers o on o.id = d.offer_id where o.brand_id = $1 order by d.starts_at desc limit 20`, [b.id]),
      q(pool, "select count(*) n from missing_orders where brand_id = $1 and status = 'open'", [b.id]),
      q(pool, `select p.offer_id "offerId", p.starts_at "startsAt", p.ends_at "endsAt", p.amount_paise "amountPaise" from promotions p join offers o on o.id = p.offer_id where o.brand_id = $1 order by p.starts_at desc limit 20`, [b.id]),
    ]);
    return { brand: { id: b.id, slug: b.slug, name: b.name, tagline: b.tagline, story: b.story, category: b.category, palette: b.palette, websiteUrl: b.website_url, status: b.status, fundsPaise, photo: b.photos[0] ?? null, photos: b.photos, customers: b.customers, rating: b.rating_count ? Math.round((b.rating_sum / b.rating_count) * 10) / 10 : null, ratings: b.rating_count, partner: false, reward: "cash", traction: b.show_traction, campus: null }, offers, daily, drops, missing: m.n, promotions, pricing };
  });
  // ---------- Money in ----------
  app.get("/v1/studio/topups", async (req): Promise<{ topups: Topup[] }> => {
    const b = await myBrand((await requireUser(req)).id);
    return { topups: await q(pool, `select id, amount_paise "amountPaise", status, returned_paise "returnedPaise", created_at "createdAt" from topups where brand_id = $1 and status <> 'closed' order by created_at desc limit 20`, [b.id]) };
  });
  app.post("/v1/studio/topups", perPerson(10), async (req) => {
    const u = await requireUser(req), b = await myBrand(u.id);
    const { amountPaise } = z.object({ amountPaise: z.number().int().min(500_00, "Add at least ₹500.").max(5_00_000_00, "Add at most ₹5,00,000 at a time.") }).parse(req.body);
    return startTopup(b.id, u.id, amountPaise);
  });
  app.post("/v1/studio/topups/:id/check", perPerson(30), async (req) => {
    const b = await myBrand((await requireUser(req)).id), { id } = z.object({ id: z.uuid() }).parse(req.params);
    if (!(await q(pool, "select 1 from topups where id = $1 and brand_id = $2", [id, b.id])).length) throw notFound();
    // If they can't be reached right now, the founder just sees "waiting", and our own check follows up.
    return { status: await checkTopup(id).catch((e) => { if (e instanceof PayError) return "open"; throw e; }) };
  });
  app.post("/v1/studio/promote", perPerson(10), async (req) => {
    const b = await myBrand((await requireUser(req)).id), p = z.object({ offerId: z.uuid(), days: z.number().int().min(1).max(30) }).parse(req.body);
    await promote(b.id, p.offerId, p.days);
    return { ok: true };
  });
  app.post("/v1/studio/brand", async (req) => {
    const u = await requireUser(req), b = NewBrand.parse(req.body);
    // Their campus follows their verified email, never what they type.
    const base = b.name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "startup";
    for (const slug of [base, `${base}-${token(3).toLowerCase().replace(/[^a-z0-9]/g, "x")}`]) {
      const [r] = await q(pool, `insert into brands (owner_id, slug, name, tagline, story, category, palette, website_url, campus_id) values ($1,$2,$3,$4,$5,$6,$7,$8,(select campus_id from users where id = $1)) on conflict do nothing returning id`,
        [u.id, slug, b.name, b.tagline, b.story, b.category, b.palette, b.websiteUrl]);
      if (r) return { id: r.id };
      if ((await q(pool, "select 1 from brands where owner_id = $1", [u.id])).length) break;
    }
    throw conflict("exists", "You already have a startup on Cashvapas.");
  });
  app.post("/v1/studio/offers", async (req) => {
    const b = await myBrand((await requireUser(req)).id), o = NewOffer.parse(req.body);
    const [r] = await q(pool, `insert into offers (brand_id, title, details, landing_url, coupon, public_bps, member_bps, sharer_bps, platform_bps, order_cap_paise, hold_days, budget_paise, ends_at)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id`,
      [b.id, o.title, o.details, o.landingUrl, o.coupon, o.publicBps, o.memberBps, o.sharerBps, config.platformBps, o.orderCapPaise, o.holdDays, o.budgetPaise, o.endsAt ?? null]);
    return { id: r.id };
  });
  app.post("/v1/studio/offers/:id/status", async (req) => {
    const b = await myBrand((await requireUser(req)).id);
    const { id } = z.object({ id: z.uuid() }).parse(req.params), { status } = z.object({ status: z.enum(["live", "paused"]) }).parse(req.body);
    const from = status === "live" ? "paused" : "live"; // An offer still in review can't be switched on by its founder.
    const [r] = await q(pool, "update offers set status = $3 where id = $1 and brand_id = $2 and status = $4 returning id", [id, b.id, status, from]);
    if (!r) throw conflict("not_allowed", "This offer can't be changed right now.");
    clearFeedCache();
    return { ok: true };
  });
  app.post("/v1/studio/drops", async (req) => {
    const b = await myBrand((await requireUser(req)).id), d = NewDrop.parse(req.body);
    const [o] = await q(pool, "select * from offers where id = $1 and brand_id = $2 and status in ('live','paused')", [d.offerId, b.id]);
    if (!o) throw notFound("Pick one of your approved offers.");
    if (d.bps <= o.member_bps) throw bad("rate", `A drop has to beat your usual rate of ${o.member_bps / 100}%.`);
    if (d.bps + o.sharer_bps + o.platform_bps > 9000) throw bad("rate", "Cashback, sharing and fees can’t add up to more than 90%.");
    try {
      return await tx(async (c) => {
        // The database refuses overlaps, but many at once would wait on each other in a circle. One at a time, each gets its answer.
        await c.query("select pg_advisory_xact_lock(hashtextextended($1, 19))", [o.id]);
        const [r] = await q(c, "insert into drops (offer_id, user_bps, slots, starts_at, ends_at) values ($1,$2,$3,$4,$5) returning id", [o.id, d.bps, d.slots, d.startsAt, d.endsAt]);
        return { id: r.id as string };
      });
    } catch (e: any) { if (e.code === "23P01") throw conflict("overlap", "This offer already has a drop at that time."); throw e; }
  });
}
