import type { FastifyInstance } from "fastify";
import { CATEGORIES, type Campus, type Offer, type Page, type Traction } from "@cashvapas/shared";
import { z } from "zod";
import { fromApp } from "../auth";
import { pool, q } from "../db";
import { brandCard } from "../cards";
import { cached } from "../feed-cache";
import { listDrops } from "../drops";
import { productsOf } from "./products";
import { checksOf } from "./profile";
import { capFor, OFFER_IS_OPEN, VISIBLE } from "../rewards";
import { bad, notFound } from "../errors";
import { contactOf } from "./studio";
import { categoryId } from "../fields";

const LIVE = OFFER_IS_OPEN;
const FROM = `from offers o join brands b on b.id = o.brand_id left join accounts a on a.kind = 'brand_funds' and a.owner_id = b.id`;
const COLS = `o.*, ${capFor()} order_cap_paise, b.slug, b.name, b.tagline, b.category, b.palette, b.photos, b.customers, b.rating_sum, b.rating_count, b.kind, b.reward`;
const toOffer = (r: any): Offer => ({
  id: r.id, title: r.title, details: r.details, publicBps: r.public_bps, memberBps: r.member_bps, sharerBps: r.sharer_bps,
  orderCapPaise: r.order_cap_paise, holdDays: r.hold_days, endsAt: r.ends_at, coupon: r.coupon, minOrderPaise: r.min_order_paise, flatPaise: r.flat_paise, productIds: r.product_ids, version: r.version,
  brand: brandCard(r),
});

const Cursor = z.tuple([z.number().int(), z.string().uuid()]);
function readCursor(s: string) {
  try { return Cursor.parse(JSON.parse(Buffer.from(s, "base64url").toString())); } catch { throw bad("cursor", "That page link is no longer valid."); }
}

export async function publicRoutes(app: FastifyInstance) {
  app.get("/v1/offers", async (req, reply) => {
    const p = z.object({ q: z.string().trim().max(60).optional(), category: categoryId.optional(), cursor: z.string().max(200).optional(), sort: z.enum(["popular", "new", "rate"]).default("popular"), campus: z.string().max(60).optional(), kind: z.enum(["startup", "partner"]).optional(), sells: z.enum(["online", "chat", "person"]).optional(), open: z.literal("1").optional(), rate: z.coerce.number().int().min(1).max(70).optional() }).parse(req.query), app = fromApp(req);
    reply.header("cache-control", "public, max-age=15, stale-while-revalidate=60").header("vary", "x-client");
    return cached(JSON.stringify([p.q?.toLowerCase(), p.category, p.cursor, p.sort, p.campus, p.kind, p.sells, p.open, p.rate, app]), async () => {
      const [score, id] = p.cursor ? readCursor(p.cursor) : [null, null];
      const like = p.q ? `%${p.q.replace(/[\\%_]/g, "\\$&")}%` : null;
      const by = { popular: "o.score", new: "extract(epoch from o.created_at)::bigint", rate: "o.public_bps" }[p.sort];
      const rows = await q(pool, `select ${COLS}, ${by} as rank ${FROM} where ${LIVE}
        and ($1::text is null or b.category = $1)
        and ($2::text is null or (b.name || ' ' || b.tagline) ilike $2 or o.title ilike $2)
        and ($3::bigint is null or (${by}, o.id) < ($3::bigint, $4::uuid))
        and ($5::text is null or b.campus_id = (select id from campuses where slug = $5))
        and ($6::text is null or b.kind = $6) and (b.in_app or not $7::boolean)
        and ($8::text is null or $8 = any(b.sells)) and ($9::boolean is not true or open_now(b.hours) or exists (select 1 from places l where l.brand_id = b.id and l.active and l.listed and open_now(l.hours))) and ($10::int is null or (o.public_bps >= $10 and o.flat_paise is null))
        order by ${by} desc, o.id desc limit 25`, [p.category ?? null, like, score, id, p.campus ?? null, p.kind ?? null, app, p.sells ?? null, !!p.open, p.rate ? p.rate * 100 : null]);
      const items = rows.slice(0, 24), last = items.at(-1);
      // Paid places appear once, on the first page, and always say so.
      const paid = p.cursor || p.q || p.sort !== "popular" || p.kind === "partner" || p.sells || p.open || p.rate ? [] : await q(pool, `select ${COLS} ${FROM} join promotions s on s.offer_id = o.id and now() between s.starts_at and s.ends_at where ${LIVE}
        and ($1::text is null or b.category = $1) and ($2::text is null or b.campus_id = (select id from campuses where slug = $2)) order by s.starts_at limit 4`, [p.category ?? null, p.campus ?? null]);
      return { sponsored: paid.map(toOffer), items: items.map(toOffer), next: rows.length > 24 ? Buffer.from(JSON.stringify([last.rank, last.id])).toString("base64url") : null };
    });
  });
  app.get("/v1/campuses", async (_req, reply): Promise<{ campuses: Campus[] }> => {
    reply.header("cache-control", "public, max-age=60");
    return { campuses: await q(pool, `select c.slug, c.name, c.city, (select count(distinct b.id) ${FROM} where ${LIVE} and b.campus_id = c.id) startups from campuses c order by 4 desc, c.name`) };
  });
  // Every open page polls this, so one query a second serves any number of viewers.
  let drops: { at: number; value: ReturnType<typeof listDrops> } | undefined;
  app.get("/v1/drops", async (_req, reply) => {
    if (!drops || Date.now() - drops.at > 1000) {
      const mine = { at: Date.now(), value: listDrops() };
      drops = mine;
      mine.value.catch(() => { if (drops === mine) drops = undefined; });
    }
    reply.header("cache-control", "public, max-age=1");
    return { items: await drops.value, now: new Date().toISOString() };
  });
  app.get("/v1/brands/:slug", async (req, reply) => {
    const { slug } = z.object({ slug: z.string().max(80) }).parse(req.params);
    const [b] = await q(pool, "select b.*, (select name from campuses where id = b.campus_id) campus, open_now(b.hours) open_now from brands b where b.slug = $1 and " + VISIBLE, [slug]);
    if (!b) throw notFound("We couldn't find that startup.");
    if (!b.in_app && fromApp(req)) throw notFound(`${b.name} doesn’t allow its links in apps. Open it from our website.`);
    const [places, products, checks, offers, reviews] = await Promise.all([q(pool, `select name, address, hours, case when hours is null then null else open_now(hours) end "openNow" from places where brand_id = $1 and active and listed order by created_at`, [b.id]), productsOf(b.id), b.kind === "startup" ? checksOf(b.id) : [],
      q(pool, `select ${COLS} ${FROM} where ${LIVE} and b.id = $1 order by o.member_bps desc`, [b.id]),
      q(pool, `select r.id, r.rating, r.body, r.reply, r.created_at "createdAt", c.number from reviews r join customers c on c.brand_id = r.brand_id and c.user_id = r.user_id where r.brand_id = $1 and not r.hidden order by r.created_at desc limit 20`, [b.id])]);
    reply.header("cache-control", "public, max-age=15, stale-while-revalidate=60").header("vary", "x-client");
    return { brand: { id: b.id, ...brandCard(b), story: b.story, websiteUrl: b.website_url, photos: b.photos, traction: b.show_traction, campus: b.campus }, offers: offers.map(toOffer), reviews, products, contact: { ...contactOf(b), openNow: b.hours ? b.open_now : null }, places: places as any, checks: checks as any };
  });
  // The page a founder can hand to an investor. Every number comes from orders we handled, not from the founder.
  app.get("/v1/brands/:slug/traction", async (req, reply): Promise<Traction> => {
    const { slug } = z.object({ slug: z.string().max(80) }).parse(req.params);
    const [b] = await q(pool, `select * from brands b where b.slug = $1 and ${VISIBLE} and b.show_traction`, [slug]);
    if (!b) throw notFound("This startup hasn’t shared its numbers.");
    reply.header("cache-control", "public, max-age=60");
    return { brand: brandCard(b), ...(await traction(b.id)) };
  });
  app.get("/v1/images/:id", { config: { rateLimit: false } }, async (req, reply) => {
    const { id } = z.object({ id: z.string().regex(/^[0-9a-f]{32}$/) }).parse(req.params), small = (req.query as any).w === "480";
    const [i] = await q(pool, `select ${small ? "small" : "large"} as data from images where id = $1`, [id]);
    if (!i) throw notFound();
    // Named by its contents, so it can be cached forever.
    return reply.header("cache-control", "public, max-age=31536000, immutable").header("cross-origin-resource-policy", "cross-origin").type("image/webp").send(i.data);
  });
}
/** Only orders whose return window has passed: an order that can still be sent back could be made just for this page, and the startup has paid our fee on every one that counts. Two orders on one day aren't a repeat buyer. */
export async function traction(brandId: string): Promise<Omit<Traction, "brand">> {
  const [[t], months] = await Promise.all([
    q(pool, `select count(*) orders, coalesce(sum(amount_paise - refunded_paise),0)::bigint "salesPaise", count(distinct user_id) buyers, min(created_at) since,
        count(*) filter (where source not in ('manual','missing','place')) automatic, (select count(*) from conversions where brand_id = $1 and status = 'pending') waiting,
        (select count(*) from (select 1 from conversions where brand_id = $1 and status = 'confirmed' and user_id is not null group by user_id having count(distinct (created_at at time zone 'Asia/Kolkata')::date) > 1) x) repeat
      from conversions where brand_id = $1 and status = 'confirmed'`, [brandId]),
    q(pool, `select to_char(m, 'YYYY-MM') "month", (select count(*) from conversions v where v.brand_id = $1 and v.status = 'confirmed' and date_trunc('month', v.created_at at time zone 'Asia/Kolkata') = m) orders,
        (select count(*) from (select min(created_at) first from conversions where brand_id = $1 and status = 'confirmed' and user_id is not null group by user_id) c where date_trunc('month', c.first at time zone 'Asia/Kolkata') = m) "newCustomers"
      from generate_series(date_trunc('month', now() at time zone 'Asia/Kolkata') - interval '5 months', date_trunc('month', now() at time zone 'Asia/Kolkata'), interval '1 month') m order by m`, [brandId])]);
  return { orders: t.orders, salesPaise: t.salesPaise, buyers: t.buyers, repeatBuyers: t.repeat, since: t.since, automatic: t.automatic, waiting: t.waiting, months };
}
