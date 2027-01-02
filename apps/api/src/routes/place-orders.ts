import type { FastifyInstance } from "fastify";
import type { BillPage, PlacePage, StudioBill, StudioPlace, StudioPlaceOrders } from "@cashvapas/shared";
import { z } from "zod";
import { currentUser, requireConfirmed, requireUser } from "../auth";
import { brandCard } from "../cards";
import { shortCode } from "../connect/engine";
import { pool, q, tx } from "../db";
import { conflict, notFound } from "../errors";
import { Hours, perPerson } from "../fields";
import { config } from "../config";
import { escalateMissing, reportMissing } from "../missing";
import { agreeAmount, approveBill, billBehind, cancelOrder, claimPaid, confirmOrder, declineOrder, dropBill, gotIt, handOver, myOrders, placeOrder, returnOrder, salesOrders, startBill } from "../place-orders";
import { capFor, OFFER_IS_OPEN, VISIBLE } from "../rewards";
import { did, myBrand, mySales } from "../team";

const Id = z.object({ id: z.uuid() });
const Code = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{12}$/, "That QR code isn’t one of ours.") });
const amount = z.number().int().positive("Enter the amount on the bill.").max(1_00_000_00, "Enter an amount up to ₹1,00,000.");
const MAX_PLACES = 10;
const items = z.array(z.object({ productId: z.uuid(), qty: z.number().int().min(1).max(99, "Up to 99 of each item.") })).max(20, "Up to 20 different items on one bill.").refine((l) => new Set(l.map((x) => x.productId)).size === l.length, "The same item is on the list twice.");
const Secret = z.object({ token: z.string().regex(/^[\w-]{32}$/, "That code isn’t one of ours.") });
const OFFERS = `select o.id, o.title, o.details, o.public_bps "publicBps", o.member_bps "memberBps", ${capFor()} "orderCapPaise", o.min_order_paise "minOrderPaise", o.flat_paise "flatPaise", o.product_ids "productIds", o.version, greatest(o.hold_days, 1) "holdDays" from offers o join brands b on b.id = o.brand_id left join accounts a on a.kind = 'brand_funds' and a.owner_id = b.id where b.id = $1 and ${OFFER_IS_OPEN}`;
/** What can go on a bill: on sale right now, with a price. */
const GOODS = `select id, name, price_paise "pricePaise", section, photo from products where brand_id = $1 and removed_at is null and hidden_at is null and state = 'published' and available and price_paise is not null and (starts_at is null or starts_at > now()) order by section, name`;
const placeName = z.string().trim().min(2, "Give this place a name, like Main gate.").max(40);

export async function placeOrderRoutes(app: FastifyInstance) {
  // ---------- Customers ----------
  /** What a printed code opens. It always shows today's offers, and says so when there are none. */
  app.get("/v1/at/:code", async (req): Promise<PlacePage> => {
    const { code } = Code.parse(req.params), u = await currentUser(req);
    const [b] = await q(pool, "select b.*, p.name place from places p join brands b on b.id = p.brand_id where p.code = $1 and p.active and " + VISIBLE + " and b.kind = 'startup'", [code]);
    if (!b && (await q(pool, "select 1 from old_codes where code = $1", [code])).length) throw notFound("The seller replaced this code. Ask them for the new one.");
    if (!b) throw notFound("This code isn’t in use right now. Pay the seller as usual; there’s no cashback on this one.");
    const [offers, [x], goods] = await Promise.all([
      q(pool, `${OFFERS} order by o.member_bps desc`, [b.id]),
      q(pool, `select (select id from orders where brand_id = $1 and user_id = $2 and status = 'waiting' and expires_at > now()) waiting, exists (select 1 from claims c join drops d on d.id = c.drop_id join offers o on o.id = d.offer_id where o.brand_id = $1 and c.user_id = $2 and c.status = 'held' and c.expires_at > now()) holding`, [b.id, u?.id ?? null]), q(pool, GOODS, [b.id])]);
    return { place: b.place, brand: brandCard(b), offers: offers as any, items: goods as any, itemsOnly: b.bill_by === "items", waitingId: x.waiting, holdingDrop: x.holding };
  });
  /** What a seller's own screen shows: one sale, for one customer, for a few minutes. */
  app.get("/v1/bills/:token", perPerson(60), async (req, reply): Promise<BillPage> => {
    reply.header("cache-control", "no-store");
    const u = await currentUser(req), x = await billBehind(Secret.parse(req.params).token);
    if (x.status === "approved" && x.taken_by !== u?.id) throw conflict("used", "Someone has already used this code. Ask the seller to make a new one for you.");
    const [[b], [offer]] = await Promise.all([q(pool, `select b.* from brands b where b.id = $1 and ${VISIBLE}`, [x.brand_id]), q(pool, `${OFFERS} and o.id = $2`, [x.brand_id, x.offer_id])]);
    if (!b) throw notFound("This seller isn’t on Cashvapas right now. Pay them as usual; there’s no cashback on this one.");
    return { brand: brandCard(b), offer: (offer as any) ?? null, amountPaise: x.amount_paise, items: x.items, expiresAt: x.expires_at, orderId: x.status === "approved" ? x.order_id : null };
  });
  app.post("/v1/bills/:token/approve", perPerson(10), async (req) => {
    const u = await requireUser(req);
    return approveBill(u, Secret.parse(req.params).token, z.object({ version: z.number().int().positive(), ref: z.string().max(20).optional() }).parse(req.body));
  });
  app.post("/v1/at/:code/orders", perPerson(10), async (req) => {
    const u = await requireUser(req), { code } = Code.parse(req.params);
    return placeOrder(u, code, z.object({ offerId: z.uuid(), amountPaise: amount, key: z.uuid(), ref: z.string().max(20).optional(), items: items.optional(), version: z.number().int().positive().optional() }).parse(req.body));
  });
  app.get("/v1/place-orders", async (req) => ({ orders: await myOrders((await requireUser(req)).id) }));
  app.get("/v1/place-orders/:id", async (req) => {
    const [o] = await myOrders((await requireUser(req)).id, Id.parse(req.params).id);
    if (!o) throw notFound("We can’t find that order.");
    return o;
  });
  app.post("/v1/place-orders/:id/paid", perPerson(20), async (req) => {
    const u = await requireUser(req);
    await claimPaid(u.id, Id.parse(req.params).id, z.object({ method: z.enum(["cash", "upi"]),
      // Letters and numbers only, so nobody saves a UPI ID here by mistake.
      paymentRef: z.string().transform((s) => s.replace(/\s/g, "").toUpperCase()).pipe(z.string().regex(/^[A-Z0-9]{6,40}$/, "Copy the UPI reference number from your payment app. It has only letters and numbers.")).optional() }).parse(req.body));
    return { ok: true };
  });
  app.post("/v1/place-orders/:id/cancel", perPerson(20), async (req) => { await cancelOrder((await requireUser(req)).id, Id.parse(req.params).id); return { ok: true }; });
  app.post("/v1/place-orders/:id/got", perPerson(20), async (req) => { await gotIt((await requireUser(req)).id, Id.parse(req.params).id); return { ok: true }; });
  app.post("/v1/place-orders/:id/agree", perPerson(20), async (req) => { await agreeAmount((await requireUser(req)).id, Id.parse(req.params).id, z.object({ amountPaise: amount }).parse(req.body).amountPaise); return { ok: true }; });
  app.post("/v1/place-orders/:id/report", perPerson(10), async (req) => {
    const u = await requireUser(req), [o] = await q(pool, "select click_id, amount_paise from orders where id = $1 and user_id = $2", [Id.parse(req.params).id, u.id]);
    if (!o) throw notFound("We can’t find that order.");
    // The seller said no to their report, so this is the second look they were promised.
    const [m] = await q(pool, "select id, decide_by from missing_orders where click_id = $1 and status = 'declined'", [o.click_id]);
    if (m) { await escalateMissing(u.id, m.id); return { id: m.id, decideBy: m.decide_by }; }
    return reportMissing(u.id, { clickId: o.click_id, amountPaise: o.amount_paise });
  });

  // ---------- Sellers: owners and employees ----------
  app.get("/v1/studio/place-orders", async (req): Promise<StudioPlaceOrders> => { const b = await mySales((await requireUser(req)).id); return { orders: await salesOrders(b.id, b.owner) }; });
  app.post("/v1/studio/place-orders/:id/confirm", async (req) => {
    const u = await requireUser(req), b = await mySales(u.id);
    const p = z.object({ amountPaise: amount, later: z.boolean().default(false) }).parse(req.body);
    return confirmOrder(b.id, u.id, Id.parse(req.params).id, p.amountPaise, p.later);
  });
  app.post("/v1/studio/place-orders/:id/handed", async (req) => {
    const u = await requireUser(req), b = await mySales(u.id);
    return handOver(b.id, u.id, Id.parse(req.params).id, z.object({ items: z.array(z.object({ id: z.number().int().positive(), handed: z.number().int().min(0).max(99) })).max(20).optional() }).parse(req.body).items);
  });
  /** What the seller can put on a bill, and the offers open right now. */
  app.get("/v1/studio/bills", async (req) => { const b = await mySales((await requireUser(req)).id), [offers, goods] = await Promise.all([q(pool, `${OFFERS} order by o.member_bps desc`, [b.id]), q(pool, GOODS, [b.id])]); return { offers, items: goods }; });
  app.post("/v1/studio/bills", perPerson(30), async (req) => {
    const u = await requireUser(req), b = await mySales(u.id), r = await startBill(b.id, u.id, z.object({ offerId: z.uuid(), amountPaise: amount.optional(), items: items.optional() }).parse(req.body));
    return { id: r.id, url: `${config.WEB_ORIGIN}/bill/${r.token}`, expiresAt: r.expiresAt };
  });
  app.get("/v1/studio/bills/:id", async (req): Promise<StudioBill> => {
    const b = await mySales((await requireUser(req)).id), [x] = await q(pool, "select x.status, x.expires_at, x.expires_at <= now() as late, x.amount_paise, x.order_id, k.code from bills x left join orders o on o.id = x.order_id left join clicks k on k.id = o.click_id where x.id = $1 and x.brand_id = $2", [Id.parse(req.params).id, b.id]);
    if (!x) throw notFound("We can’t find that sale.");
    return { status: x.status === "open" && x.late ? "expired" : x.status, amountPaise: x.amount_paise, expiresAt: x.expires_at, orderId: x.order_id, code: x.code };
  });
  app.post("/v1/studio/bills/:id/cancel", async (req) => { const b = await mySales((await requireUser(req)).id); await dropBill(b.id, Id.parse(req.params).id); return { ok: true }; });
  app.post("/v1/studio/place-orders/:id/decline", async (req) => {
    const u = await requireUser(req), b = await mySales(u.id);
    await declineOrder(b.id, u.id, Id.parse(req.params).id, z.object({ reason: z.string().trim().min(5, "Say why in a few words. Your customer will see it.").max(300) }).parse(req.body).reason);
    return { ok: true };
  });
  app.post("/v1/studio/place-orders/:id/return", async (req) => {
    const u = await requireUser(req), b = await mySales(u.id);
    return returnOrder(b.id, u.id, Id.parse(req.params).id, z.object({ key: z.uuid(), amountPaise: amount.optional() }).parse(req.body));
  });

  // ---------- Places: owners only ----------
  app.get("/v1/studio/places", async (req) => {
    const b = await myBrand((await requireUser(req)).id);
    return { places: await q<StudioPlace>(pool, `select p.id, p.name, p.code, p.active, p.address, p.hours, p.listed, p.created_at "createdAt", p.code_at "codeAt", (select count(*) from old_codes x where x.place_id = p.id) "oldCodes", (select count(*) from orders o where o.place_id = p.id and o.status = 'accepted') orders from places p where p.brand_id = $1 order by p.active desc, p.created_at`, [b.id]), max: MAX_PLACES };
  });
  const save = async (brandId: string, work: (c: Parameters<Parameters<typeof tx>[0]>[0]) => Promise<any>) => {
    try {
      return await tx(async (c) => {
        await c.query("select 1 from brands where id = $1 for no key update", [brandId]);
        const out = await work(c), [{ n }] = await q(c, "select count(*) n from places where brand_id = $1 and active", [brandId]) as any;
        if (n > MAX_PLACES) throw conflict("too_many", `You can have ${MAX_PLACES} places. Switch one off first.`);
        return out;
      });
    } catch (e: any) { if (e.constraint === "places_name") throw conflict("exists", "You already have a place with that name."); throw e; }
  };
  app.post("/v1/studio/places", perPerson(20), async (req) => {
    const u = await requireUser(req), b = await myBrand(u.id), { name } = z.object({ name: placeName }).parse(req.body);
    return save(b.id, async (c) => { const [p] = await q(c, "insert into places (brand_id, name, code) values ($1,$2,$3) returning id, code", [b.id, name, shortCode() + shortCode()]); await did(c, b.id, u.id, "place.added", p.id, { name }); return p; });
  });
  app.post("/v1/studio/places/:id", perPerson(30), async (req) => {
    const u = await requireUser(req), b = await myBrand(u.id), { id } = Id.parse(req.params), p = z.object({ name: placeName.optional(), active: z.boolean().optional(), address: z.string().trim().max(200, "Keep the address under 200 characters.").optional(), hours: Hours.optional(), listed: z.boolean().optional() }).parse(req.body);
    await save(b.id, async (c) => {
      const [r] = await q(c, "update places set name = coalesce($3, name), active = coalesce($4, active), address = coalesce($5, address), hours = case when $6 then $7::jsonb else hours end, listed = coalesce($8, listed) where id = $1 and brand_id = $2 returning name, address, listed", [id, b.id, p.name ?? null, p.active ?? null, p.address ?? null, p.hours !== undefined, p.hours ? JSON.stringify(p.hours) : null, p.listed ?? null]);
      if (!r) throw notFound();
      if (r.listed && r.address.length < 5) throw conflict("address", "Add the address before you show this place on your page.");
      await did(c, b.id, u.id, "place.changed", id, { name: r.name, changed: Object.keys(p) });
    });
    return { ok: true };
  });
  /** For a code that was copied, lost or photographed. The old one stops at once, and can never be used again. */
  app.post("/v1/studio/places/:id/code", perPerson(5), async (req) => {
    const { user: u } = await requireConfirmed(req), b = await myBrand(u.id), { id } = Id.parse(req.params);
    return tx(async (c) => {
      const [p] = await q(c, "select code, name from places where id = $1 and brand_id = $2 for update", [id, b.id]);
      if (!p) throw notFound();
      const code = shortCode() + shortCode();
      await c.query("insert into old_codes (code, place_id, retired_by) values ($1,$2,$3)", [p.code, id, u.id]);
      await c.query("update places set code = $2, code_at = now() where id = $1", [id, code]);
      await did(c, b.id, u.id, "place.code", id, { name: p.name });
      return { code };
    });
  });
}
