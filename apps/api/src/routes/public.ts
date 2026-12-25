import type { FastifyInstance } from "fastify";
import { CATEGORIES, type Offer, type Page } from "@pehla/shared";
import { z } from "zod";
import { pool, q } from "../db";
import { listDrops } from "../drops";
import { OFFER_IS_OPEN } from "../rewards";
import { bad, notFound } from "../errors";

export const categoryId = z.enum(CATEGORIES.map((c) => c.id) as [string, ...string[]]);
const LIVE = OFFER_IS_OPEN;
const FROM = `from offers o join brands b on b.id = o.brand_id join accounts a on a.kind = 'brand_funds' and a.owner_id = b.id`;
const COLS = `o.*, b.slug, b.name, b.tagline, b.category, b.palette`;
const toOffer = (r: any): Offer => ({
  id: r.id, title: r.title, details: r.details, publicBps: r.public_bps, memberBps: r.member_bps, sharerBps: r.sharer_bps,
  orderCapPaise: r.order_cap_paise, holdDays: r.hold_days, endsAt: r.ends_at, coupon: r.coupon,
  brand: { slug: r.slug, name: r.name, tagline: r.tagline, category: r.category, palette: r.palette },
});

// The feed is the same for everyone, so a short shared cache absorbs traffic spikes. Bounded so odd searches can't fill memory.
const cache = new Map<string, { until: number; value: Promise<Page<Offer>> }>();
export const clearFeedCache = () => cache.clear();
function cached(key: string, load: () => Promise<Page<Offer>>) {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  if (cache.size >= 500) cache.delete(cache.keys().next().value!);
  const value = load();
  cache.set(key, { until: Date.now() + 15_000, value });
  value.catch(() => cache.delete(key));
  return value;
}
const Cursor = z.tuple([z.number().int(), z.string().uuid()]);
function readCursor(s: string) {
  try { return Cursor.parse(JSON.parse(Buffer.from(s, "base64url").toString())); } catch { throw bad("cursor", "That page link is no longer valid."); }
}

export async function publicRoutes(app: FastifyInstance) {
  app.get("/v1/offers", async (req, reply) => {
    const p = z.object({ q: z.string().trim().max(60).optional(), category: categoryId.optional(), cursor: z.string().max(200).optional() }).parse(req.query);
    reply.header("cache-control", "public, max-age=15, stale-while-revalidate=60");
    return cached(JSON.stringify([p.q?.toLowerCase(), p.category, p.cursor]), async () => {
      const [score, id] = p.cursor ? readCursor(p.cursor) : [null, null];
      const like = p.q ? `%${p.q.replace(/[\\%_]/g, "\\$&")}%` : null;
      const rows = await q(pool, `select ${COLS} ${FROM} where ${LIVE}
        and ($1::text is null or b.category = $1)
        and ($2::text is null or (b.name || ' ' || b.tagline) ilike $2 or o.title ilike $2)
        and ($3::int is null or (o.score, o.id) < ($3::int, $4::uuid))
        order by o.score desc, o.id desc limit 25`, [p.category ?? null, like, score, id]);
      const items = rows.slice(0, 24), last = items.at(-1);
      return { items: items.map(toOffer), next: rows.length > 24 ? Buffer.from(JSON.stringify([last.score, last.id])).toString("base64url") : null };
    });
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
    const [b] = await q(pool, "select * from brands where slug = $1 and status = 'approved'", [slug]);
    if (!b) throw notFound("We couldn't find that startup.");
    const offers = await q(pool, `select ${COLS} ${FROM} where ${LIVE} and b.id = $1 order by o.member_bps desc`, [b.id]);
    reply.header("cache-control", "public, max-age=15, stale-while-revalidate=60");
    return { brand: { id: b.id, slug: b.slug, name: b.name, tagline: b.tagline, story: b.story, category: b.category, palette: b.palette, websiteUrl: b.website_url }, offers: offers.map(toOffer) };
  });
}
