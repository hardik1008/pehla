import type { FastifyInstance } from "fastify";
import { bpsForFlat, type Studio, type StudioDrop, type Takeouts, type Topup } from "@cashvapas/shared";
import { z } from "zod";
import { requireConfirmed, requireUser } from "../auth";
import { config, isProd } from "../config";
import { token } from "../crypto";
import { pool, q, tx } from "../db";
import { bad, conflict, notFound } from "../errors";
import { categoryId, link, perPerson, upiId } from "../fields";
import { balance } from "../ledger";
import { checkTopup, promote, startTopup } from "../money";
import { PayError, topupsOn } from "../razorpay";
import { askTakeout, spare } from "../safety";
import { did, myBrand } from "../team";
import { clearFeedCache } from "../feed-cache";
import { OFFER_IS_OPEN } from "../rewards";

const text = (min: number, max: number, what: string) => z.string().trim().min(min, `${what} is too short.`).max(max, `${what} can be at most ${max} characters.`);
const bps = (what: string, min = 0) => z.number().int().min(min, `${what} must be at least ${min / 100}%.`).max(7000, `${what} can be at most 70%.`);

export const NewBrand = z.object({ name: text(2, 40, "The name"), tagline: text(5, 80, "The one-line pitch"), story: z.string().trim().max(1500).default(""), category: categoryId, palette: z.number().int().min(0).max(5), websiteUrl: link, sells: z.array(z.enum(["online", "chat", "person"])).max(3).optional() });
export const NewOffer = z.object({
  title: text(5, 80, "The title"), details: z.string().trim().max(600).default(""), landingUrl: link,
  coupon: z.string().trim().max(30).nullish().transform((s) => s || null),
  publicBps: bps("Cashback", 100), memberBps: bps("The campus rate", 100), sharerBps: bps("The sharing reward"),
  orderCapPaise: z.number().int().min(100_00).max(1e9), holdDays: z.number().int().min(0).max(90), budgetPaise: z.number().int().min(500_00, "The budget must be at least ₹500.").max(1e10),
  startsAt: z.iso.datetime().nullish(), endsAt: z.iso.datetime().nullish(),
  minOrderPaise: z.number().int().min(0).max(1e9).default(0), flatPaise: z.number().int().min(10_00, "A fixed reward is at least ₹10.").max(1e7).nullish().transform((n) => n ?? null),
  productIds: z.array(z.uuid()).max(60).default([]).transform((l) => [...new Set(l)].sort()), draft: z.boolean().default(false),
}).refine((o) => o.minOrderPaise <= o.orderCapPaise, "The smallest bill can’t be more than the amount that counts.")
  .refine((o) => !o.flatPaise || o.minOrderPaise > 0, "Set a smallest bill for a fixed reward, so a tiny order can’t earn it.")
  .refine((o) => !o.flatPaise || bpsForFlat(o.flatPaise, o.minOrderPaise) <= 7000, "The fixed reward can be at most 70% of the smallest bill.")
  // Everything that sets money aside works in percentages, so a fixed reward carries the one that always covers it.
  .transform((o) => { const b = o.flatPaise ? bpsForFlat(o.flatPaise, o.minOrderPaise) : 0; return b ? { ...o, publicBps: b, memberBps: b } : o; }).refine((o) => o.memberBps >= o.publicBps, "The campus rate can't be lower than the public rate.")
  .refine((o) => o.memberBps + o.sharerBps + config.platformBps <= 9000, `Cashback, sharing and our ${config.platformBps / 100}% fee can’t add up to more than 90%.`)
  .refine((o) => !o.endsAt || Date.parse(o.endsAt) > Date.now(), "The end date has passed.")
  .refine((o) => !o.endsAt || !o.startsAt || Date.parse(o.endsAt) > Date.parse(o.startsAt), "The offer has to end after it starts.");
/** Chosen items have to be this startup's own, and only work where a person looks at the bill. */
export async function checkItems(db: Db, brandId: string, ids: string[]) {
  if (!ids.length) return;
  if ((await q(db, "select count(*) n from products where id = any($1::uuid[]) and brand_id = $2 and removed_at is null", [ids, brandId]))[0]!.n !== ids.length) throw bad("productIds", "One of those items isn’t on your list any more. Choose again.");
  const [x] = await q(db, "select method from connections where brand_id = $1", [brandId]);
  if (x && x.method !== "manual") throw bad("productIds", "Your website only tells us the total of an order, so an offer there has to cover everything.");
}

type Db = Parameters<typeof q>[0];
/** One side of the counter each: our team doesn't run startups here, and an employee leaves one before starting their own. */
export async function mayOwn(db: Db, userId: string) {
  if ((await q(db, "select 1 from users where id = $1 and staff is not null", [userId])).length) throw conflict("staff", "People on the Cashvapas team can’t run a startup here.");
  if ((await q(db, "select 1 from brand_members where user_id = $1", [userId])).length) throw conflict("works_elsewhere", "That person works for another startup here. They need to leave it first.");
}
/** Nothing comes back when that person already has a startup. */
export async function addBrand(db: Db, ownerId: string, b: z.infer<typeof NewBrand>, status: "review" | "approved" = "review"): Promise<{ id: string; slug: string } | null> {
  // Their campus follows their email, never what they type.
  const base = b.name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "startup";
  for (const slug of [base, `${base}-${token(3).toLowerCase().replace(/[^a-z0-9]/g, "x")}`]) {
    const [r] = await q(db, `insert into brands (owner_id, slug, name, tagline, story, category, palette, website_url, status, sells, campus_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,(select campus_id from users where id = $1)) on conflict do nothing returning id, slug`,
      [ownerId, slug, b.name, b.tagline, b.story, b.category, b.palette, b.websiteUrl, status, b.sells ?? []]);
    if (r) return r as { id: string; slug: string };
    if ((await q(db, "select 1 from brands where owner_id = $1", [ownerId])).length) return null;
  }
  return null;
}
export async function addOffer(db: Db, brandId: string, o: z.infer<typeof NewOffer>, status: "draft" | "review" | "live" = "review"): Promise<string> {
  await checkItems(db, brandId, o.productIds);
  const [r] = await q(db, `insert into offers (brand_id, title, details, landing_url, coupon, public_bps, member_bps, sharer_bps, platform_bps, order_cap_paise, hold_days, budget_paise, ends_at, status, starts_at, min_order_paise, flat_paise, product_ids)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) returning id`,
    [brandId, o.title, o.details, o.landingUrl, o.coupon, o.publicBps, o.memberBps, o.sharerBps, config.platformBps, o.orderCapPaise, o.holdDays, o.budgetPaise, o.endsAt ?? null, status, o.startsAt ?? null, o.minOrderPaise, o.flatPaise, o.productIds]);
  return r!.id;
}

export const contactOf = (b: any) => ({ sells: b.sells, phone: b.phone, whatsapp: b.whatsapp, instagram: b.instagram, contactEmail: b.contact_email, serviceArea: b.service_area, hours: b.hours });
const pricing = { feeBps: config.platformBps, promoDayPaise: config.PROMO_DAY_PAISE, promoPlaces: config.PROMO_PLACES, topups: topupsOn };
const NewDrop = z.object({ offerId: z.uuid(), bps: bps("Drop cashback", 100), slots: z.number().int().min(5, "Offer at least 5 places.").max(1000, "Offer at most 1,000 places."), startsAt: z.iso.datetime().transform((s) => new Date(s)), endsAt: z.iso.datetime().transform((s) => new Date(s)) })
  .refine((d) => +d.startsAt > Date.now() - 60_000, "The start time has passed.")
  .refine((d) => { const h = (+d.endsAt - +d.startsAt) / 3600_000; return h >= 0.25 && h <= 168; }, "A drop lasts between 15 minutes and 7 days.");

export async function studioRoutes(app: FastifyInstance) {
  app.get("/v1/studio", async (req): Promise<Studio> => {
    const u = await requireUser(req);
    const [b] = await q(pool, "select * from brands where owner_id = $1", [u.id]);
    if (!b) {
      const [[w], invites] = await Promise.all([
        q(pool, "select b.name, b.slug, coalesce(x.method = 'manual', false) manual from brand_members m join brands b on b.id = m.brand_id left join connections x on x.brand_id = b.id where m.user_id = $1", [u.id]),
        u.email ? q(pool, `select m.id, b.name "brandName" from brand_members m join brands b on b.id = m.brand_id where m.email = $1 and m.user_id is null order by m.created_at limit 20`, [u.email]) : []]);
      return { brand: null, workplace: (w as any) ?? null, invites: w ? [] : (invites as any), offers: [], open: false, daily: [], drops: [], missing: 0, waiting: 0, promotions: [], pricing };
    }
    const [fundsPaise, offers, daily, drops, [m], promotions, shown] = await Promise.all([
      balance(pool, "brand_funds", b.id),
      q(pool, `select o.id, o.title, o.details, o.public_bps "publicBps", o.member_bps "memberBps", o.sharer_bps "sharerBps", o.order_cap_paise "orderCapPaise", o.hold_days "holdDays", o.starts_at "startsAt", o.ends_at "endsAt", o.coupon, o.min_order_paise "minOrderPaise", o.flat_paise "flatPaise", o.product_ids "productIds", o.version, o.status_reason reason,
          o.status, o.landing_url "landingUrl", o.budget_paise "budgetPaise", o.spent_paise "spentPaise",
          (select count(*) from clicks k where k.offer_id = o.id) clicks,
          (select count(*) from conversions v where v.offer_id = o.id and v.status <> 'reversed') orders,
          (select coalesce(sum(amount_paise - refunded_paise),0)::bigint from conversions v where v.offer_id = o.id and v.status <> 'reversed') "salesPaise"
        from offers o where o.brand_id = $1 order by o.created_at desc`, [b.id]),
      q(pool, `select to_char(g.d, 'YYYY-MM-DD') as day, coalesce(k.n,0) clicks, coalesce(v.n,0) orders, coalesce(v.s,0)::bigint "salesPaise"
        from generate_series((now() at time zone 'Asia/Kolkata')::date - 29, (now() at time zone 'Asia/Kolkata')::date, interval '1 day') as g(d)
        left join (select (created_at at time zone 'Asia/Kolkata')::date d, count(*) n from clicks where brand_id = $1 and not is_test and created_at > now() - interval '31 days' group by 1) k on k.d = g.d::date
        left join (select (created_at at time zone 'Asia/Kolkata')::date d, count(*) n, sum(amount_paise - refunded_paise) s from conversions where brand_id = $1 and status <> 'reversed' and created_at > now() - interval '31 days' group by 1) v on v.d = g.d::date
        order by 1`, [b.id]),
      q<StudioDrop>(pool, `select d.id, o.title "offerTitle", d.user_bps bps, d.slots, d.taken, d.starts_at "startsAt", d.ends_at "endsAt", d.status, d.status_reason reason, (select count(*) from claims c where c.drop_id = d.id and c.status = 'ordered') orders,
        (select count(*) from drop_reminders r where r.drop_id = d.id) reminders from drops d join offers o on o.id = d.offer_id where o.brand_id = $1 order by d.starts_at desc limit 20`, [b.id]),
      q(pool, "select (select count(*) from missing_orders where brand_id = $1 and status = 'open') n, (select count(*) from orders where brand_id = $1 and status = 'waiting' and expires_at > now()) waiting", [b.id]),
      q(pool, `select p.offer_id "offerId", p.starts_at "startsAt", p.ends_at "endsAt", p.amount_paise "amountPaise" from promotions p join offers o on o.id = p.offer_id where o.brand_id = $1 order by p.starts_at desc limit 20`, [b.id]),
      q(pool, `select 1 from offers o join brands b on b.id = o.brand_id left join accounts a on a.kind = 'brand_funds' and a.owner_id = b.id where b.id = $1 and ${OFFER_IS_OPEN} limit 1`, [b.id]),
    ]);
    return { open: shown.length > 0, brand: { id: b.id, slug: b.slug, name: b.name, tagline: b.tagline, story: b.story, category: b.category, palette: b.palette, websiteUrl: b.website_url, status: b.status, fundsPaise, photo: b.photos[0] ?? null, photos: b.photos, customers: b.customers, rating: b.rating_count ? Math.round((b.rating_sum / b.rating_count) * 10) / 10 : null, ratings: b.rating_count, partner: false, reward: "cash", traction: b.show_traction, campus: null, statusReason: b.status_reason, statusAt: b.status_at, listing: b.listing, contact: contactOf(b), billBy: b.bill_by, asked: b.asked }, workplace: null, invites: [], offers, daily, drops, missing: m.n, waiting: m.waiting, promotions, pricing };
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
  app.get("/v1/studio/takeouts", async (req): Promise<Takeouts> => {
    const b = await myBrand((await requireUser(req)).id);
    return { ...(await spare(pool, b.id)), holdDays: config.TOPUP_HOLD_DAYS, takeouts: await q(pool, `select id, amount_paise "amountPaise", upi, status, created_at "createdAt" from takeouts where brand_id = $1 order by created_at desc limit 20`, [b.id]) };
  });
  app.post("/v1/studio/takeouts", perPerson(10), async (req) => {
    const { user: u } = await requireConfirmed(req), b = await myBrand(u.id);
    const t = z.object({ key: z.uuid(), amountPaise: z.number().int().min(100_00, "Take out at least ₹100.").max(1_00_000_00, "You can take out up to ₹1,00,000 at a time."), upi: upiId }).parse(req.body), r = await askTakeout(b.id, u.id, t);
    // Where the money goes is the one thing nobody should be able to change quietly.
    if (!(await q(pool, "select 1 from brand_activity where brand_id = $1 and action = 'money.takeout' and target = $2", [b.id, r.id])).length) await did(pool, b.id, u.id, "money.takeout", r.id, { amountPaise: t.amountPaise, upi: t.upi.replace(/^(.{2})[^@]*/, "$1…") });
    return r;
  });
  app.post("/v1/studio/promote", perPerson(10), async (req) => {
    const b = await myBrand((await requireUser(req)).id), p = z.object({ offerId: z.uuid(), days: z.number().int().min(1).max(30) }).parse(req.body);
    await promote(b.id, p.offerId, p.days);
    return { ok: true };
  });
  app.post("/v1/studio/brand", async (req) => {
    const u = await requireUser(req), b = NewBrand.parse(req.body);
    await mayOwn(pool, u.id);
    const made = await tx(async (c) => { const r = await addBrand(c, u.id, b); if (r) { await c.query("delete from brand_drafts where user_id = $1", [u.id]); await did(c, r.id, u.id, "page.sent", r.id); } return r; });
    if (!made) throw conflict("exists", "You already have a startup on Cashvapas.");
    return { id: made.id };
  });
  /** What they've typed so far. It's only theirs, and it's removed once they send it or after 60 days. */
  app.get("/v1/studio/draft", async (req) => { const u = await requireUser(req), [d] = await q(pool, "select data, updated_at from brand_drafts where user_id = $1", [u.id]); return { data: d?.data ?? null, savedAt: d?.updated_at ?? null }; });
  app.post("/v1/studio/draft", perPerson(60), async (req) => {
    const u = await requireUser(req), { data } = z.object({ data: z.record(z.string().max(40), z.union([z.string().max(1500), z.number(), z.boolean(), z.array(z.string().max(40)).max(10)])).refine((o) => Object.keys(o).length <= 30, "That’s more than we can keep.") }).parse(req.body);
    await mayOwn(pool, u.id);
    if ((await q(pool, "select 1 from brands where owner_id = $1", [u.id])).length) throw conflict("exists", "You already have a startup on Cashvapas.");
    const [d] = await q(pool, "insert into brand_drafts (user_id, data) values ($1,$2) on conflict (user_id) do update set data = excluded.data, updated_at = now() returning updated_at", [u.id, JSON.stringify(data)]);
    return { savedAt: d!.updated_at };
  });
  app.post("/v1/studio/offers", async (req) => {
    const u = await requireUser(req), b = await myBrand(u.id), o = NewOffer.parse(req.body);
    return tx(async (c) => { const id = await addOffer(c, b.id, o, o.draft ? "draft" : "review"); await did(c, b.id, u.id, "offer.added", id, { title: o.title, draft: o.draft }); return { id }; });
  });
  app.post("/v1/studio/offers/:id/status", async (req) => {
    const u = await requireUser(req), b = await myBrand(u.id);
    const { id } = z.object({ id: z.uuid() }).parse(req.params), { status } = z.object({ status: z.enum(["live", "paused", "archived"]) }).parse(req.body);
    // An offer still in review can't be switched on by its founder. Anything can be put away.
    const from = { live: ["paused"], paused: ["live"], archived: ["draft", "review", "live", "paused", "rejected"] }[status];
    await tx(async (c) => {
      if (status === "archived" && (await q(c, "select 1 from drops where offer_id = $1 and status = 'approved' and ends_at > now()", [id])).length) throw conflict("drop", "This offer has a drop coming up. Wait until it’s over, or write to us to cancel it.");
      const [r] = await q(c, "update offers set status = $3 where id = $1 and brand_id = $2 and status = any($4) returning title", [id, b.id, status, from]);
      if (!r) throw conflict("not_allowed", "This offer can't be changed right now.");
      await did(c, b.id, u.id, `offer.${status}`, id, { title: r.title });
    });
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
