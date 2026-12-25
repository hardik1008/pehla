import type { FastifyInstance } from "fastify";
import type { AdminQueue } from "@pehla/shared";
import { z } from "zod";
import { requireAdmin } from "../auth";
import { pool, q, tx } from "../db";
import { notFound } from "../errors";
import { sharedBalance } from "../ledger";
import { fundBrand, settlePayout } from "../rewards";
import { clearFeedCache } from "./public";
const Id = z.object({ id: z.uuid() });
const reference = z.string().trim().min(4, "Enter the bank reference.").max(80);

export async function adminRoutes(app: FastifyInstance) {
  app.get("/v1/admin/queue", async (req): Promise<AdminQueue> => {
    await requireAdmin(req);
    const [brands, offers, payouts, revenuePaise, drops, [dead]] = await Promise.all([
      q(pool, `select b.id, b.slug, b.name, b.tagline, b.story, b.category, b.palette, b.website_url "websiteUrl", b.status, coalesce(u.email, u.phone) "ownerEmail", coalesce(a.balance_paise,0) "fundsPaise"
        from brands b join users u on u.id = b.owner_id left join accounts a on a.kind = 'brand_funds' and a.owner_id = b.id order by (b.status = 'review') desc, b.created_at desc limit 200`),
      q(pool, `select o.id, o.title, b.name "brandName", o.landing_url "landingUrl", o.member_bps "memberBps", o.public_bps "publicBps", o.sharer_bps "sharerBps", o.budget_paise "budgetPaise" from offers o join brands b on b.id = o.brand_id where o.status = 'review' order by o.created_at limit 100`),
      q(pool, `select p.id, p.amount_paise "amountPaise", p.upi, p.status, p.created_at "createdAt", coalesce(u.email, u.phone) email from payouts p join users u on u.id = p.user_id where p.status = 'requested' order by p.created_at limit 100`),
      sharedBalance(pool, "platform_revenue"),
      q(pool, `select d.id, b.name "brandName", o.title "offerTitle", d.user_bps bps, d.slots, d.starts_at "startsAt", d.ends_at "endsAt", coalesce(a.balance_paise,0) "fundsPaise",
        (d.slots * o.order_cap_paise * (d.user_bps + o.sharer_bps + o.platform_bps) / 10000)::bigint "maxCostPaise"
        from drops d join offers o on o.id = d.offer_id join brands b on b.id = o.brand_id left join accounts a on a.kind = 'brand_funds' and a.owner_id = b.id where d.status = 'review' and d.ends_at > now() order by d.starts_at limit 100`),
      q(pool, "select (select count(*) from deliveries where status = 'dead') + (select count(*) from push_deliveries where status = 'dead' and next_at > now() - interval '7 days') n"),
    ]);
    return { brands, offers, payouts, revenuePaise, drops, deadDeliveries: dead.n };
  });
  const setStatus = (table: "brands" | "offers" | "drops", allowed: [string, ...string[]]) => async (req: any) => {
    const admin = await requireAdmin(req), { id } = Id.parse(req.params), { status } = z.object({ status: z.enum(allowed) }).parse(req.body);
    await tx(async (c) => {
      const [r] = await q(c, `update ${table} set status = $2 where id = $1 returning id`, [id, status]);
      if (!r) throw notFound();
      await c.query("insert into audit_log (actor_id, action, target) values ($1,$2,$3)", [admin.id, `${table}.${status}`, id]);
    });
    clearFeedCache();
    return { ok: true };
  };
  app.post("/v1/admin/brands/:id/status", setStatus("brands", ["approved", "suspended"]));
  app.post("/v1/admin/offers/:id/status", setStatus("offers", ["live", "rejected"]));
  app.post("/v1/admin/drops/:id/status", setStatus("drops", ["approved", "rejected", "cancelled"]));
  app.post("/v1/admin/brands/:id/funds", async (req) => {
    const admin = await requireAdmin(req), { id } = Id.parse(req.params);
    const b = z.object({ amountPaise: z.number().int().positive().max(1e10), reference }).parse(req.body);
    await fundBrand(id, b.amountPaise, b.reference, admin.id);
    clearFeedCache();
    return { ok: true };
  });
  app.post("/v1/admin/payouts/:id/settle", async (req) => {
    const admin = await requireAdmin(req), { id } = Id.parse(req.params);
    const b = z.object({ status: z.enum(["paid", "failed"]), reference }).parse(req.body);
    await settlePayout(id, b.status, b.reference, admin.id);
    return { ok: true };
  });
}
