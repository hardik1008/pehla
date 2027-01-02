import type { FastifyInstance, FastifyRequest } from "fastify";
import { randomBytes } from "node:crypto";
import { DECISION_CODES, isAmazon, YES_CODES, type DecisionCode, type StudioOrders } from "@cashvapas/shared";
import { z } from "zod";
import { requireStaff, requireConfirmed, requireUser } from "../auth";
import { ADAPTERS, detect, type Method } from "../connect/adapters";
import { getConnection, ingest, retestClears, setUp, startTest } from "../connect/engine";
import { safeFetch } from "../connect/safe-fetch";
import { sha256 } from "../crypto";
import { pool, q, tx } from "../db";
import { bad, conflict, HttpError, notFound } from "../errors";
import { categoryId, link, perPerson } from "../fields";
import { decideMissing, sellerRecord } from "../missing";
import { returnOrder } from "../place-orders";
import { clearFeedCache } from "../feed-cache";
import { did, myBrand, mySales } from "../team";

const Method_ = z.enum(Object.keys(ADAPTERS) as [Method, ...Method[]]);
const Setup = z.object({ method: Method_, settings: z.record(z.string(), z.unknown()).default({}), secret: z.string().trim().min(8, "That secret looks too short.").max(200).optional() });
const Id = z.object({ id: z.uuid() });
const NO_CODES = (Object.keys(DECISION_CODES) as DecisionCode[]).filter((c) => !(YES_CODES as readonly string[]).includes(c)) as [DecisionCode, ...DecisionCode[]];
const reason = z.string().trim().min(5, "Say why in a few words. The shopper will see it.").max(300);

export async function connectRoutes(app: FastifyInstance) {
  // These make our server visit other websites, so nobody gets to do it in bulk.
  const visits = app.createRateLimit({ max: 20, timeWindow: "10 minutes", keyGenerator: (r) => `visit:${(r as any).who}` });
  const mayVisit = async (req: FastifyRequest, who: string) => { (req as any).who = who; const l = await visits(req); if (!l.isAllowed && l.isExceeded) throw new HttpError(429, "slow_down", "That’s a lot of checks. Try again in ten minutes."); };

  // ---------- Founders ----------
  app.post("/v1/studio/connect/detect", async (req) => {
    const b = await myBrand((await requireUser(req)).id); await mayVisit(req, b.id);
    const page = await safeFetch(b.website_url).catch(() => null);
    return { method: detect(b.website_url, page), opened: !!page };
  });
  app.get("/v1/studio/connect", async (req) => {
    const [b] = await q(pool, "select id from brands where owner_id = $1", [(await requireUser(req)).id]);
    return { connection: b ? await getConnection(b.id) : null };
  });
  app.post("/v1/studio/connect", async (req) => {
    const { user: u } = await requireConfirmed(req), b = await myBrand(u.id), s = Setup.parse(req.body);
    if (s.method === "network" || s.method === "tag") throw bad("method", "Affiliate networks are for partner stores. Contact the Cashvapas team.");
    const r = await setUp(b.id, s.method, s.settings, s.method === "shopify" ? s.secret : undefined);
    await did(pool, b.id, u.id, "store.connected", b.id, { method: s.method });
    clearFeedCache();
    return { ...r, brandId: b.id };
  });
  const test = async (b: any) => {
    const [o] = await q(pool, "select landing_url from offers where brand_id = $1 order by (status = 'live') desc, created_at desc limit 1", [b.id]);
    return startTest(b.id, o?.landing_url ?? b.website_url);
  };
  app.post("/v1/studio/connect/test", async (req) => { const b = await myBrand((await requireUser(req)).id); await mayVisit(req, b.id); return test(b); });

  // Orders the founder types in, for stores that sell in chats.
  app.post("/v1/studio/orders", async (req) => {
    const u = await requireUser(req), b = await mySales(u.id);
    const o = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6}$/, "The code has six letters and numbers."), amountPaise: z.number().int().positive("Enter the amount they paid.").max(1e9) }).parse(req.body);
    if ((await q(pool, "select 1 from orders o join clicks k on k.id = o.click_id where k.code = $1 and o.brand_id = $2", [o.code, b.id])).length) throw conflict("in_list", "This order is already in your list. Confirm it there.");
    const [x] = await q(pool, "select method from connections where brand_id = $1", [b.id]);
    if (x?.method !== "manual") throw conflict("method", "Your store reports orders by itself.");
    const [k] = await q(pool, "select id, user_id from clicks where code = $1 and brand_id = $2", [o.code, b.id]);
    if (!k) throw notFound("We don’t know that code. Check it with your customer.");
    if (!b.owner && k.user_id === u.id) throw conflict("own_code", "That’s your own code. Ask someone else on your team to enter it.");
    // After a cancelled entry the same code can be used again, so a wrong amount can be put right.
    const [{ n }] = await q(pool, "select count(*) n from conversions where click_id = $1 and status = 'reversed'", [k.id]) as any;
    const r = await ingest(b.id, "manual", { type: "order", click: k.id, orderId: n ? `${o.code}-${n + 1}` : o.code, amountPaise: o.amountPaise });
    if (r.status === "test") { await retestClears(b.id); clearFeedCache(); }
    // Also fills in the name if an earlier try stopped right here.
    else if (r.id) await pool.query("insert into brand_activity (brand_id, actor_id, action, target) select $1, $2, 'sale.added', $3::uuid where not exists (select 1 from brand_activity where target = $3::uuid and action = 'sale.added')", [b.id, u.id, r.id]);
    return { status: r.status };
  });
  app.get("/v1/studio/orders", async (req): Promise<StudioOrders> => {
    const b = await mySales((await requireUser(req)).id), s = z.object({ q: z.string().trim().max(60).optional(), page: z.coerce.number().int().min(0).max(1000).default(0) }).parse(req.query), like = s.q ? `${s.q.replace(/^#/, "").replace(/[\\%_]/g, "\\$&")}%` : null;
    const [found, missing] = await Promise.all([
      q(pool, `select v.id, v.external_id "orderRef", v.amount_paise "amountPaise", v.refunded_paise "refundedPaise", v.cashback_paise + v.sharer_paise + v.platform_paise as "costPaise", (select coalesce(u.email, u.phone, 'Deleted account') from brand_activity a join users u on u.id = a.actor_id where a.target = v.id and a.action = 'sale.added' limit 1) "by", v.status, v.source, v.created_at "createdAt", v.confirm_at "confirmAt", c.number, o.id "placeOrderId", p.name place
        from conversions v left join orders o on o.click_id = v.click_id left join places p on p.id = o.place_id left join customers c on c.brand_id = v.brand_id and c.user_id = v.user_id where v.brand_id = $1 and ($2::text is null or v.external_id ilike $2 or v.external_id ilike '#' || $2 or c.number::text = $3) order by v.created_at desc, v.id limit 51 offset $4`, [b.id, like, s.q?.replace(/\D/g, "") || null, s.page * 50]),
      q(pool, `select m.id, m.order_ref "orderRef", m.amount_paise "amountPaise", m.status, m.decide_by "decideBy", m.created_at "createdAt", k.created_at "clickedAt", k.code is not null chat, k.in_person "atStall", m.payment_ref "paymentRef" from missing_orders m join clicks k on k.id = m.click_id where m.brand_id = $1 and m.status = 'open' order by m.decide_by limit 50`, [b.id])]);
    // What things cost, who sold what, and answering reports are the owner's business.
    const orders = found.slice(0, 50), next = found.length > 50 ? s.page + 1 : null;
    return b.owner ? { orders, missing, next } : { next, orders: orders.map((o: any) => ({ ...o, costPaise: null, by: null })), missing: [] };
  });
  app.post("/v1/studio/orders/:id/cancel", async (req) => {
    const u = await requireUser(req), b = await mySales(u.id), { id } = Id.parse(req.params);
    const [v] = await q(pool, "select v.external_id, o.id placed from conversions v left join orders o on o.click_id = v.click_id where v.id = $1 and v.brand_id = $2", [id, b.id]);
    if (!v) throw notFound();
    if (v.placed) { await returnOrder(b.id, u.id, v.placed, { key: id }); return { ok: true }; }
    const [x] = await q(pool, "select method from connections where brand_id = $1", [b.id]);
    await ingest(b.id, x.method, { type: "cancel", orderId: v.external_id });
    await pool.query("insert into brand_activity (brand_id, actor_id, action, target) select $1, $2, 'sale.returned', $3::uuid where not exists (select 1 from brand_activity where target = $3::uuid and action = 'sale.returned')", [b.id, u.id, id]);
    return { ok: true };
  });
  app.post("/v1/studio/missing/:id", async (req) => {
    const b = await myBrand((await requireUser(req)).id), d = z.discriminatedUnion("approve", [z.object({ approve: z.literal(true) }), z.object({ approve: z.literal(false), reason })]).parse(req.body);
    await decideMissing(Id.parse(req.params).id, d.approve, d.approve ? null : d.reason, { ownerOf: b.id });
    return { ok: true };
  });
  app.post("/v1/studio/reviews/:id/reply", async (req) => {
    const b = await myBrand((await requireUser(req)).id), { reply } = z.object({ reply: z.string().trim().min(2, "Write a reply.").max(500) }).parse(req.body);
    if (!(await pool.query("update reviews set reply = $3 where id = $1 and brand_id = $2", [Id.parse(req.params).id, b.id, reply])).rowCount) throw notFound();
    return { ok: true };
  });
  app.post("/v1/studio/traction", async (req) => {
    const b = await myBrand((await requireUser(req)).id), { on } = z.object({ on: z.boolean() }).parse(req.body);
    await pool.query("update brands set show_traction = $2 where id = $1", [b.id, on]);
    return { ok: true };
  });

  // ---------- Photos ----------
  await app.register(async (photos) => {
    photos.addContentTypeParser(["image/jpeg", "image/png", "image/webp"], { parseAs: "buffer", bodyLimit: 10 * 1024 * 1024 }, (_r, body, done) => done(null, body));
    photos.post("/v1/studio/photos", perPerson(20), async (req) => {
      const b = await myBrand((await requireUser(req)).id);
      if (!Buffer.isBuffer(req.body)) throw bad("type", "Use a JPG, PNG or WebP photo.");
      return { id: await savePhoto(b.id, req.body) };
    });
  });
  app.post("/v1/studio/photos/arrange", async (req) => {
    const b = await myBrand((await requireUser(req)).id), { ids, remove } = z.object({ ids: z.array(z.string()).max(6), remove: z.string().optional() }).parse(req.body);
    await tx(async (c) => {
      const [{ photos }] = await q<{ photos: string[] }>(c, "select photos from brands where id = $1 for update", [b.id]) as any;
      if (new Set(ids).size !== ids.length || ids.some((i) => !photos.includes(i))) throw bad("photos", "Those photos don’t match. Reload and try again.");
      // One that was just uploaded in another tab isn't on this list yet. Only the photo they chose to remove goes.
      const next = [...ids, ...photos.filter((p: string) => !ids.includes(p))].filter((p) => p !== remove);
      await c.query("update brands set photos = $2 where id = $1", [b.id, next]);
      await c.query("delete from images i where brand_id = $1 and id = $2 and not exists (select 1 from products p where p.photo = i.id)", [b.id, remove && !next.includes(remove) && photos.includes(remove) ? remove : ""]);
    });
    clearFeedCache();
    return { ok: true };
  });

  // ---------- Partner stores, set up by the Cashvapas team ----------
  const bps = z.number().int().min(0).max(7000);
  /** What the store pays us, split into what shoppers get and what we keep. */
  const rates = (reward: string, commissionBps: number, publicBps: number) => {
    if (reward === "none" && publicBps) throw bad("publicBps", "This store gives nothing back, so its rate has to be 0.");
    if (reward !== "none" && publicBps < 10) throw bad("publicBps", "Give shoppers at least 0.1%, or choose no cashback.");
    if (publicBps > commissionBps) throw bad("publicBps", "That’s more than the store pays you, so every order would lose money.");
    return commissionBps - publicBps;
  };
  app.post("/v1/admin/partners", async (req) => {
    const admin = await requireStaff(req, "settings");
    const p = z.object({ name: z.string().trim().min(2).max(40), tagline: z.string().trim().min(5).max(80), category: categoryId, websiteUrl: link, creditPaise: z.number().int().min(0).max(1e10).default(0), method: z.enum(["network", "tag"]).default("network"), reward: z.enum(["cash", "points", "none"]).default("cash"), inApp: z.boolean().default(true),
      commissionBps: bps.optional(), publicBps: bps.default(0), holdDays: z.number().int().min(0).max(90).default(0) }).parse(req.body), tag = p.method === "tag";
    if (tag && p.reward !== "none") throw bad("reward", "This store never tells us about orders, so we can’t give anything back for them.");
    if (isAmazon(p.websiteUrl) && (p.reward !== "none" || p.inApp)) throw bad("reward", "Amazon doesn’t let partners give cashback or points, or use its links in an app.");
    const keep = rates(p.reward, p.commissionBps ?? p.publicBps, p.publicBps), settings = ADAPTERS[p.method].settings.parse(req.body), slug = `${p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "store"}-${randomBytes(2).toString("hex")}`;
    const id = await tx(async (c) => {
      // A store that never reports orders never owes anything, but one with no money and no credit stays hidden.
      const [b] = await q(c, "insert into brands (kind, slug, name, tagline, category, palette, website_url, status, credit_paise, reward, in_app) values ('partner',$1,$2,$3,$4,(select count(*)::int from brands where kind = 'partner'),$5,'approved',$6,$7,$8) returning id", [slug, p.name, p.tagline, p.category, p.websiteUrl, tag ? 100 : p.creditPaise, p.reward, p.inApp]);
      await c.query(`insert into offers (brand_id, title, landing_url, public_bps, member_bps, sharer_bps, platform_bps, order_cap_paise, hold_days, budget_paise, status) values ($1,$2,$3,$4,$4,0,$8,$5,$6,$7,'live')`, [b.id, `${{ cash: "Cashback", points: "Points", none: "Shop" }[p.reward]} at ${p.name}`, p.websiteUrl, p.publicBps, 1_00_000_00, p.holdDays, 1e12, keep]);
      await c.query("insert into audit_log (actor_id, action, target) values ($1,'partner.create',$2)", [admin.id, b.id]);
      return b.id as string;
    });
    const made = await setUp(id, p.method, settings);
    clearFeedCache();
    return { id, slug, ...made };
  });
  /** Networks change what they pay. Visits already made keep the rate they were promised. */
  app.post("/v1/admin/partners/:id/rates", async (req) => {
    const admin = await requireStaff(req, "settings"), { id } = Id.parse(req.params), p = z.object({ commissionBps: bps, publicBps: bps }).parse(req.body);
    await tx(async (c) => {
      const [b] = await q(c, "select reward from brands where id = $1 and kind = 'partner'", [id]);
      if (!b) throw notFound();
      await c.query("update offers set public_bps = $2, member_bps = $2, platform_bps = $3 where brand_id = $1", [id, p.publicBps, rates(b.reward, p.commissionBps, p.publicBps)]);
      await c.query("insert into audit_log (actor_id, action, target, data) values ($1,'partner.rates',$2,$3)", [admin.id, id, p]);
    });
    clearFeedCache();
    return { ok: true };
  });
  app.get("/v1/admin/brands/:id/connect", async (req) => { await requireStaff(req, "startups"); return { connection: await getConnection(Id.parse(req.params).id) }; });
  app.get("/v1/admin/brands/:id/record", async (req) => { await requireStaff(req, "startups"); return sellerRecord(Id.parse(req.params).id); });
  app.post("/v1/admin/brands/:id/connect/test", async (req) => {
    const admin = await requireStaff(req, "startups"), { id } = Id.parse(req.params); await mayVisit(req, admin.id);
    const [b] = await q(pool, "select * from brands where id = $1", [id]);
    if (!b) throw notFound();
    return test(b);
  });
  app.post("/v1/admin/missing/:id", async (req) => {
    const admin = await requireStaff(req, "support"), d = z.discriminatedUnion("approve", [z.object({ approve: z.literal(true), code: z.enum(YES_CODES, "Say what you based this on.") }), z.object({ approve: z.literal(false), code: z.enum(NO_CODES, "Say what you based this on."), reason })]).parse(req.body);
    await decideMissing(Id.parse(req.params).id, d.approve, d.approve ? null : d.reason, { admin: admin.id, code: d.code });
    return { ok: true };
  });
  /** One person deals with it, so two don't answer differently. Anyone on the team can take it over. */
  app.post("/v1/admin/missing/:id/take", async (req) => {
    const admin = await requireStaff(req, "support"), { id } = Id.parse(req.params), { on } = z.object({ on: z.boolean() }).parse(req.body);
    await tx(async (c) => {
      const r = await c.query("update missing_orders set owner_id = case when $2 then $3::uuid end where id = $1 and status = 'escalated'", [id, on, admin.id]);
      if (!r.rowCount) throw notFound("This one has already been decided.");
      await c.query("insert into audit_log (actor_id, action, target) values ($1,$2,$3)", [admin.id, on ? "missing.taken" : "missing.left", id]);
    });
    return { ok: true };
  });
  app.post("/v1/admin/reviews/:id/hide", async (req) => {
    const admin = await requireStaff(req, "support"), { id } = Id.parse(req.params);
    await tx(async (c) => {
      await c.query("select 1 from brands where id = (select brand_id from reviews where id = $1) for no key update", [id]); // the same order as writing a review
      const [r] = await q(c, "update reviews set hidden = true where id = $1 and not hidden returning brand_id, rating", [id]);
      if (!r) throw notFound();
      await c.query("update brands set rating_sum = rating_sum - $2, rating_count = rating_count - 1 where id = $1", [r.brand_id, r.rating]);
      await c.query("insert into audit_log (actor_id, action, target) values ($1,'review.hide',$2)", [admin.id, id]);
    });
    return { ok: true };
  });
}
/** Re-encodes the photo, which also strips location data and anything hidden in the file. */
export async function savePhoto(brandId: string, data: Buffer, onPage = true): Promise<string> {
  const { default: sharp } = await import("sharp");
  const make = async (size: number) => sharp(data, { limitInputPixels: 50_000_000 }).rotate().resize(size, size, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  let large: Buffer, small: Buffer;
  try {
    const m = await sharp(data, { limitInputPixels: 50_000_000 }).metadata();
    if (Math.min(m.width ?? 0, m.height ?? 0) < 400) throw bad("small", "Use a photo at least 400 pixels wide and tall.");
    [large, small] = [await make(1400), await make(560)];
  } catch (e) { if (e instanceof HttpError) throw e; throw bad("photo", "We couldn’t read that photo. Try a different one."); }
  const id = sha256(`${brandId}:${large.toString("base64")}`).toString("hex").slice(0, 32);
  await tx(async (c) => {
    // The brand first: adding the image also touches it, and two uploads doing that in the other order would block each other.
    const [b] = await q(c, "select photos from brands where id = $1 for update", [brandId]);
    if (!onPage) {
      if ((await q(c, "select count(*) n from images where brand_id = $1", [brandId]))[0].n >= 200) throw bad("full", "You’ve uploaded a lot of photos. Write to us from Help.");
      return void (await c.query("insert into images (id, brand_id, small, large) values ($1,$2,$3,$4) on conflict do nothing", [id, brandId, small, large]));
    }
    if (b.photos.includes(id)) return;
    if (b.photos.length >= 6) throw bad("full", "You can have six photos. Remove one first.");
    await c.query("insert into images (id, brand_id, small, large) values ($1,$2,$3,$4) on conflict do nothing", [id, brandId, small, large]);
    await c.query("update brands set photos = photos || $2::text where id = $1", [brandId, id]);
  });
  clearFeedCache();
  return id;
}
