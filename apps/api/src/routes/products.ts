import type { FastifyInstance } from "fastify";
import type { Product, StudioProduct } from "@cashvapas/shared";
import { z } from "zod";
import { fromApp, requireStaff, requireUser } from "../auth";
import { brandCard } from "../cards";
import { withoutTags } from "../connect/adapters";
import { pool, q, tx } from "../db";
import { bad, conflict, notFound } from "../errors";
import { categoryId, link, perPerson } from "../fields";
import { cached, clearFeedCache } from "../feed-cache";
import { capFor, OFFER_IS_OPEN, VISIBLE } from "../rewards";
import { did, myBrand } from "../team";
import { savePhoto } from "./connect";

const Id = z.object({ id: z.uuid() }), MAX = 60;
/** The best offer open right now, or nothing. A product never promises cashback by itself. */
const WITH_OFFER = `products p join brands b on b.id = p.brand_id left join lateral (select o.id offer, o.public_bps, o.member_bps, o.min_order_paise, o.flat_paise, ${capFor()} cap from offers o left join accounts a on a.kind = 'brand_funds' and a.owner_id = b.id where o.brand_id = b.id and ${OFFER_IS_OPEN} and (o.product_ids = '{}' or p.id = any(o.product_ids)) order by o.public_bps desc, o.id limit 1) s on true`;
const SHOWN = `p.removed_at is null and p.hidden_at is null and p.state = 'published' and (p.starts_at is null or p.starts_at > now()) and ${VISIBLE}`;
const COLS = "p.*, p.id pid, p.name product, b.slug, b.name, b.tagline, b.category, b.palette, b.photos, b.customers, b.rating_sum, b.rating_count, b.kind brand_kind, b.reward, s.offer, s.public_bps, s.member_bps, s.cap, s.min_order_paise, s.flat_paise";
export const toProduct = (r: any): Product => ({ id: r.pid, name: r.product, about: r.about, kind: r.kind, section: r.section, startsAt: r.starts_at, venue: r.venue, pricePaise: r.price_paise, photo: r.photo, available: r.available, link: !!r.url, brand: brandCard({ ...r, kind: r.brand_kind }), offer: r.offer ? { id: r.offer, publicBps: r.public_bps, memberBps: r.member_bps, orderCapPaise: r.cap, minOrderPaise: r.min_order_paise, flatPaise: r.flat_paise } : null });
export const productsOf = async (brandId: string) => (await q(pool, `select ${COLS} from ${WITH_OFFER} where p.brand_id = $1 and ${SHOWN} order by p.section, p.available desc, p.created_at desc limit ${MAX}`, [brandId])).map(toProduct);
/** Where a product's own page is, if it has one on the offer's site. Anywhere else, the sale couldn't be traced back to this visit. */
export async function productLink(productId: string, offerId: string): Promise<string | undefined> {
  const [p] = await q(pool, "select p.url, o.landing_url from products p join offers o on o.brand_id = p.brand_id where p.id = $1 and o.id = $2 and p.removed_at is null and p.hidden_at is null", [productId, offerId]);
  return p?.url && sameSite(p.url, p.landing_url) ? p.url : undefined;
}
const site = (u: string) => new URL(u).hostname.replace(/^www\./, ""), sameSite = (a: string, b: string) => site(a) === site(b);

const Fields = z.object({
  name: z.string().trim().min(2, "Enter a name.").max(60, "Keep the name under 60 characters."), about: z.string().trim().max(600, "Keep the description under 600 characters.").default(""),
  kind: z.enum(["product", "service", "event"]), section: z.string().trim().max(40, "Keep the heading under 40 characters.").default(""), state: z.enum(["draft", "published", "archived"]).default("published"), startsAt: z.iso.datetime().nullish().transform((s) => s ?? null), venue: z.string().trim().max(120, "Keep the venue under 120 characters.").default(""), pricePaise: z.number().int().positive("Enter a price, or leave it empty.").max(1e9).nullable(), available: z.boolean(),
  photo: z.string().regex(/^[0-9a-f]{32}$/).nullable().default(null), url: link.nullish().transform((u) => (u ? withoutTags(u) : null)),
}).refine((p) => p.kind !== "event" || p.startsAt, { path: ["startsAt"], message: "Say when the event starts." }).transform((p) => (p.kind === "event" ? p : { ...p, startsAt: null, venue: "" }));
async function check(brandId: string, p: z.infer<typeof Fields>) {
  if (p.photo && !(await q(pool, "select 1 from images where id = $1 and brand_id = $2", [p.photo, brandId])).length) throw bad("photo", "Upload that photo again.");
  if (p.url) {
    const shops = await q(pool, "select landing_url from offers where brand_id = $1 and status <> 'rejected'", [brandId]);
    if (shops.length && !shops.some((o) => sameSite(o.landing_url, p.url!))) throw bad("url", `Use a link on ${site(shops[0]!.landing_url)}, the same site as your offer. Otherwise we can’t track the order.`);
  }
}
export async function productRoutes(app: FastifyInstance) {
  app.get("/v1/products", async (req, reply) => {
    const p = z.object({ q: z.string().trim().max(60).optional(), category: categoryId.optional(), campus: z.string().max(60).optional(), kind: z.enum(["product", "service", "event"]).optional(), max: z.coerce.number().int().positive().max(1e9).optional(), all: z.literal("1").optional(), sort: z.enum(["new", "price"]).default("new"), page: z.coerce.number().int().min(0).max(40).default(0) }).parse(req.query), app = fromApp(req);
    reply.header("cache-control", "public, max-age=15, stale-while-revalidate=60").header("vary", "x-client");
    return cached(JSON.stringify(["products", p, app]), async () => {
      const like = p.q ? `%${p.q.replace(/[\\%_]/g, "\\$&")}%` : null;
      const rows = await q(pool, `select ${COLS} from ${WITH_OFFER} where ${SHOWN} and s.offer is not null and ($1::text is null or b.category = $1) and ($2::text is null or p.name ilike $2 or p.about ilike $2 or b.name ilike $2)
        and ($3::text is null or b.campus_id = (select id from campuses where slug = $3)) and ($4::text is null or p.kind = $4) and ($5::bigint is null or p.price_paise <= $5) and ($6::boolean or p.available) and (b.in_app or not $7::boolean)
        order by ${p.sort === "price" ? "p.price_paise asc nulls last, " : ""}p.created_at desc, p.id limit 25 offset $8`, [p.category ?? null, like, p.campus ?? null, p.kind ?? null, p.max ?? null, !!p.all, app, p.page * 24]);
      return { items: rows.slice(0, 24).map(toProduct), next: rows.length > 24 ? String(p.page + 1) : null };
    });
  });
  app.get("/v1/products/:id", async (req): Promise<{ product: Product }> => {
    const [r] = await q(pool, `select ${COLS} from ${WITH_OFFER} where p.id = $1 and ${SHOWN} and (b.in_app or not $2::boolean)`, [Id.parse(req.params).id, fromApp(req)]);
    if (!r) throw notFound("This isn’t on sale here any more.");
    return { product: toProduct(r) };
  });
  // ---------- Founders ----------
  app.get("/v1/studio/products", async (req): Promise<{ products: StudioProduct[]; max: number }> => {
    const b = await myBrand((await requireUser(req)).id);
    return { max: MAX, products: await q(pool, `select id, name, about, kind, price_paise "pricePaise", photo, url, available, section, starts_at "startsAt", venue, state, hidden_reason "hiddenReason" from products where brand_id = $1 and removed_at is null order by created_at desc`, [b.id]) };
  });
  app.post("/v1/studio/products", perPerson(60), async (req) => {
    const u = await requireUser(req), b = await myBrand(u.id), p = Fields.parse(req.body);
    await check(b.id, p);
    const id = await tx(async (c) => {
      await c.query("select pg_advisory_xact_lock(hashtextextended($1, 29))", [b.id]);
      if ((await q(c, "select count(*) n from products where brand_id = $1 and removed_at is null", [b.id]))[0].n >= MAX) throw conflict("full", `You can list ${MAX} products and services. Remove one first.`);
      const [r] = await q(c, "insert into products (brand_id, name, about, kind, price_paise, photo, url, available, section, starts_at, venue, state) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id", [b.id, p.name, p.about, p.kind, p.pricePaise, p.photo, p.url, p.available, p.section, p.startsAt, p.venue, p.state]);
      await did(c, b.id, u.id, "items.changed", r.id, { name: p.name, what: "added", pricePaise: p.pricePaise });
      return r.id as string;
    });
    clearFeedCache();
    return { id };
  });
  app.post("/v1/studio/products/:id", perPerson(60), async (req) => {
    const u = await requireUser(req), b = await myBrand(u.id), p = Fields.parse(req.body), { id } = Id.parse(req.params);
    await check(b.id, p);
    const [old] = await q(pool, "select price_paise from products where id = $1", [id]);
    if (!(await pool.query("update products set name = $3, about = $4, kind = $5, price_paise = $6, photo = $7, url = $8, available = $9, section = $10, starts_at = $11, venue = $12, state = $13, updated_at = now() where id = $1 and brand_id = $2 and removed_at is null", [id, b.id, p.name, p.about, p.kind, p.pricePaise, p.photo, p.url, p.available, p.section, p.startsAt, p.venue, p.state])).rowCount) throw notFound("We can’t find that product.");
    await did(pool, b.id, u.id, "items.changed", id, { name: p.name, what: "changed", ...(old?.price_paise !== p.pricePaise ? { from: old?.price_paise ?? null, pricePaise: p.pricePaise } : {}) });
    clearFeedCache();
    return { ok: true };
  });
  app.post("/v1/studio/products/:id/remove", async (req) => {
    const u = await requireUser(req), b = await myBrand(u.id), { id } = Id.parse(req.params);
    const [r] = await q(pool, "update products set removed_at = now() where id = $1 and brand_id = $2 and removed_at is null returning name", [id, b.id]);
    if (!r) throw notFound("We can’t find that product.");
    await did(pool, b.id, u.id, "items.changed", id, { name: r.name, what: "removed" });
    clearFeedCache();
    return { ok: true };
  });
  await app.register(async (photos) => {
    photos.addContentTypeParser(["image/jpeg", "image/png", "image/webp"], { parseAs: "buffer", bodyLimit: 10 * 1024 * 1024 }, (_r, body, done) => done(null, body));
    photos.post("/v1/studio/product-photos", perPerson(20), async (req) => {
      const b = await myBrand((await requireUser(req)).id);
      if (!Buffer.isBuffer(req.body)) throw bad("type", "Use a JPG, PNG or WebP photo.");
      return { id: await savePhoto(b.id, req.body, false) };
    });
  });
  // ---------- Our team ----------
  app.post("/v1/admin/products/:id/hide", async (req) => {
    const admin = await requireStaff(req, "startups"), { id } = Id.parse(req.params), { reason } = z.object({ reason: z.string().trim().min(5, "Say why in a few words. The founder will see it.").max(300).nullable() }).parse(req.body);
    await tx(async (c) => {
      const [p] = await q(c, "update products set hidden_at = case when $2::text is null then null else now() end, hidden_reason = $2 where id = $1 and removed_at is null returning brand_id, name", [id, reason]);
      if (!p) throw notFound();
      await c.query("insert into audit_log (actor_id, action, target, data) values ($1,$2,$3,$4)", [admin.id, reason ? "product.hidden" : "product.shown", p.brand_id, { product: p.name, ...(reason ? { reason } : {}) }]);
    });
    clearFeedCache();
    return { ok: true };
  });
}
