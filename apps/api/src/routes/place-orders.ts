import type { FastifyInstance } from "fastify";
import type { PlacePage, StudioPlace, StudioPlaceOrders } from "@cashvapas/shared";
import { z } from "zod";
import { currentUser, requireUser } from "../auth";
import { brandCard } from "../cards";
import { shortCode } from "../connect/engine";
import { pool, q, tx } from "../db";
import { conflict, notFound } from "../errors";
import { perPerson } from "../fields";
import { escalateMissing, reportMissing } from "../missing";
import { agreeAmount, cancelOrder, claimPaid, confirmOrder, declineOrder, myOrders, placeOrder, returnOrder, salesOrders } from "../place-orders";
import { capFor, OFFER_IS_OPEN } from "../rewards";
import { myBrand, mySales } from "../team";

const Id = z.object({ id: z.uuid() });
const Code = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{12}$/, "That QR code isn’t one of ours.") });
const amount = z.number().int().positive("Enter the amount on the bill.").max(1_00_000_00, "Enter an amount up to ₹1,00,000.");
const MAX_PLACES = 10;
const placeName = z.string().trim().min(2, "Give this place a name, like Main gate.").max(40);

export async function placeOrderRoutes(app: FastifyInstance) {
  // ---------- Customers ----------
  /** What a printed code opens. It always shows today's offers, and says so when there are none. */
  app.get("/v1/at/:code", async (req): Promise<PlacePage> => {
    const { code } = Code.parse(req.params), u = await currentUser(req);
    const [b] = await q(pool, "select b.*, p.name place from places p join brands b on b.id = p.brand_id where p.code = $1 and p.active and b.status = 'approved' and b.kind = 'startup'", [code]);
    if (!b) throw notFound("This code isn’t in use right now. Pay the seller as usual; there’s no cashback on this one.");
    const [offers, [x]] = await Promise.all([
      q(pool, `select o.id, o.title, o.details, o.public_bps "publicBps", o.member_bps "memberBps", ${capFor()} "orderCapPaise", greatest(o.hold_days, 1) "holdDays" from offers o join brands b on b.id = o.brand_id left join accounts a on a.kind = 'brand_funds' and a.owner_id = b.id where b.id = $1 and ${OFFER_IS_OPEN} order by o.member_bps desc`, [b.id]),
      q(pool, `select (select id from orders where brand_id = $1 and user_id = $2 and status = 'waiting' and expires_at > now()) waiting, exists (select 1 from claims c join drops d on d.id = c.drop_id join offers o on o.id = d.offer_id where o.brand_id = $1 and c.user_id = $2 and c.status = 'held' and c.expires_at > now()) holding`, [b.id, u?.id ?? null])]);
    return { place: b.place, brand: brandCard(b), offers: offers as any, waitingId: x.waiting, holdingDrop: x.holding };
  });
  app.post("/v1/at/:code/orders", perPerson(10), async (req) => {
    const u = await requireUser(req), { code } = Code.parse(req.params);
    return placeOrder(u, code, z.object({ offerId: z.uuid(), amountPaise: amount, key: z.uuid(), ref: z.string().max(20).optional() }).parse(req.body));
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
    return confirmOrder(b.id, u.id, Id.parse(req.params).id, z.object({ amountPaise: amount }).parse(req.body).amountPaise);
  });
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
    return { places: await q<StudioPlace>(pool, `select p.id, p.name, p.code, p.active, p.created_at "createdAt", (select count(*) from orders o where o.place_id = p.id and o.status = 'accepted') orders from places p where p.brand_id = $1 order by p.active desc, p.created_at`, [b.id]), max: MAX_PLACES };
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
    const b = await myBrand((await requireUser(req)).id), { name } = z.object({ name: placeName }).parse(req.body);
    return save(b.id, async (c) => (await q(c, "insert into places (brand_id, name, code) values ($1,$2,$3) returning id, code", [b.id, name, shortCode() + shortCode()]))[0]);
  });
  app.post("/v1/studio/places/:id", perPerson(30), async (req) => {
    const b = await myBrand((await requireUser(req)).id), { id } = Id.parse(req.params), p = z.object({ name: placeName.optional(), active: z.boolean().optional() }).parse(req.body);
    await save(b.id, async (c) => { if (!(await c.query("update places set name = coalesce($3, name), active = coalesce($4, active) where id = $1 and brand_id = $2", [id, b.id, p.name ?? null, p.active ?? null])).rowCount) throw notFound(); });
    return { ok: true };
  });
}
