import type { FastifyInstance } from "fastify";
import type { Studio } from "@pehla/shared";
import { z } from "zod";
import { requireUser } from "../auth";
import { config, isProd } from "../config";
import { seal, token } from "../crypto";
import { pool, q } from "../db";
import { conflict, notFound } from "../errors";
import { balance } from "../ledger";
import { categoryId, clearFeedCache } from "./public";

const url = z.string().trim().max(500).refine((s) => { try { const u = new URL(s); return u.protocol === "https:" || (!isProd && u.protocol === "http:"); } catch { return false; } }, "Enter a full link that starts with https://");
const text = (min: number, max: number, what: string) => z.string().trim().min(min, `${what} is too short.`).max(max, `${what} can be at most ${max} characters.`);
const bps = (what: string, min = 0) => z.number().int().min(min, `${what} must be at least ${min / 100}%.`).max(7000, `${what} can be at most 70%.`);

const NewBrand = z.object({ name: text(2, 40, "The name"), tagline: text(5, 80, "The one-line pitch"), story: z.string().trim().max(1500).default(""), category: categoryId, palette: z.number().int().min(0).max(5), websiteUrl: url });
const NewOffer = z.object({
  title: text(5, 80, "The title"), details: z.string().trim().max(600).default(""), landingUrl: url,
  coupon: z.string().trim().max(30).nullish().transform((s) => s || null),
  publicBps: bps("Cashback", 100), memberBps: bps("The campus rate", 100), sharerBps: bps("The sharing reward"),
  orderCapPaise: z.number().int().min(100_00).max(1e9), holdDays: z.number().int().min(0).max(90), budgetPaise: z.number().int().min(500_00, "The budget must be at least ₹500.").max(1e10),
  endsAt: z.iso.datetime().nullish(),
}).refine((o) => o.memberBps >= o.publicBps, "The campus rate can't be lower than the public rate.");

async function myBrand(userId: string) {
  const [b] = await q(pool, "select * from brands where owner_id = $1", [userId]);
  if (!b) throw notFound("Set up your startup first.");
  return b;
}

export async function studioRoutes(app: FastifyInstance) {
  app.get("/v1/studio", async (req): Promise<Studio> => {
    const u = await requireUser(req);
    const [b] = await q(pool, "select * from brands where owner_id = $1", [u.id]);
    if (!b) return { brand: null, offers: [], daily: [] };
    const [fundsPaise, offers, daily] = await Promise.all([
      balance(pool, "brand_funds", b.id),
      q(pool, `select o.id, o.title, o.details, o.public_bps "publicBps", o.member_bps "memberBps", o.sharer_bps "sharerBps", o.order_cap_paise "orderCapPaise", o.hold_days "holdDays", o.ends_at "endsAt", o.coupon,
          o.status, o.landing_url "landingUrl", o.budget_paise "budgetPaise", o.spent_paise "spentPaise",
          (select count(*) from clicks k where k.offer_id = o.id) clicks,
          (select count(*) from conversions v where v.offer_id = o.id and v.status <> 'reversed') orders,
          (select coalesce(sum(amount_paise),0)::bigint from conversions v where v.offer_id = o.id and v.status <> 'reversed') "salesPaise"
        from offers o where o.brand_id = $1 order by o.created_at desc`, [b.id]),
      q(pool, `select to_char(g.d, 'YYYY-MM-DD') as day, coalesce(k.n,0) clicks, coalesce(v.n,0) orders, coalesce(v.s,0)::bigint "salesPaise"
        from generate_series((now() at time zone 'Asia/Kolkata')::date - 29, (now() at time zone 'Asia/Kolkata')::date, interval '1 day') as g(d)
        left join (select (created_at at time zone 'Asia/Kolkata')::date d, count(*) n from clicks where brand_id = $1 and created_at > now() - interval '31 days' group by 1) k on k.d = g.d::date
        left join (select (created_at at time zone 'Asia/Kolkata')::date d, count(*) n, sum(amount_paise) s from conversions where brand_id = $1 and status <> 'reversed' and created_at > now() - interval '31 days' group by 1) v on v.d = g.d::date
        order by 1`, [b.id]),
    ]);
    return { brand: { id: b.id, slug: b.slug, name: b.name, tagline: b.tagline, story: b.story, category: b.category, palette: b.palette, websiteUrl: b.website_url, status: b.status, fundsPaise }, offers, daily };
  });
  app.post("/v1/studio/brand", async (req) => {
    const u = await requireUser(req), b = NewBrand.parse(req.body);
    const base = b.name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "startup";
    for (const slug of [base, `${base}-${token(3).toLowerCase().replace(/[^a-z0-9]/g, "x")}`]) {
      const [r] = await q(pool, `insert into brands (owner_id, slug, name, tagline, story, category, palette, website_url) values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict do nothing returning id`,
        [u.id, slug, b.name, b.tagline, b.story, b.category, b.palette, b.websiteUrl]);
      if (r) return { id: r.id };
      if ((await q(pool, "select 1 from brands where owner_id = $1", [u.id])).length) break;
    }
    throw conflict("exists", "You already have a startup on Pehla.");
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
  app.post("/v1/studio/secret", async (req) => {
    const b = await myBrand((await requireUser(req)).id), secret = `pk_${token(32)}`;
    await pool.query("update brands set secret_enc = $2 where id = $1", [b.id, seal(secret)]);
    return { brandId: b.id, secret };
  });
}
