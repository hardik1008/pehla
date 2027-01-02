import type { FastifyInstance } from "fastify";
import { GIFT_CARDS, PUSH_TOPICS, type MyDrops, type MyOrder, type Notifications, type PushSettings, type Wallet } from "@cashvapas/shared";
import { z } from "zod";
import { currentUser, fromApp, requireConfirmed, requireUser, sessionToken } from "../auth";
import { config } from "../config";
import { sha256 } from "../crypto";
import { pool, q, tx } from "../db";
import { emit, topicOf } from "../events";
import { isPushEndpoint, testKey } from "../push";
import { claimDrop } from "../drops";
import { notFound } from "../errors";
import { perPerson, upiId } from "../fields";
import { balance } from "../ledger";
import { CAN_DISPUTE, disputeOrder } from "../missing";
import { productLink } from "./products";
import { createClick, giftCode, requestGift, requestPayout } from "../rewards";

const uuid = z.uuid("That link isn't valid.");
const ref = z.string().max(20).optional();
export async function userRoutes(app: FastifyInstance) {
  app.post("/v1/clicks", perPerson(60), async (req) => {
    const b = z.object({ offerId: uuid, ref, productId: uuid.optional() }).parse(req.body);
    return createClick(b.offerId, await currentUser(req), b.ref, { app: fromApp(req), landing: b.productId && (await productLink(b.productId, b.offerId)) });
  });

  const Id = z.object({ id: uuid });
  app.post("/v1/drops/:id/claim", perPerson(30), async (req) => {
    const u = await requireUser(req);
    return claimDrop(Id.parse(req.params).id, u, z.object({ ref }).parse(req.body).ref);
  });
  app.post("/v1/drops/:id/remind", perPerson(30), async (req) => {
    const u = await requireUser(req), { id } = Id.parse(req.params), { on } = z.object({ on: z.boolean() }).parse(req.body);
    if (!on) await pool.query("delete from drop_reminders where drop_id = $1 and user_id = $2", [id, u.id]);
    else if (!(await pool.query("insert into drop_reminders select id, $2 from drops where id = $1 and status = 'approved' and starts_at > now() on conflict (drop_id, user_id) do update set user_id = excluded.user_id", [id, u.id])).rowCount) throw notFound("This drop has already started.");
    return { ok: true };
  });
  app.get("/v1/my-drops", async (req): Promise<MyDrops> => {
    const u = await currentUser(req);
    if (!u) return { reminders: [], claims: [] };
    const [reminders, claims] = await Promise.all([
      q(pool, "select drop_id from drop_reminders r join drops d on d.id = r.drop_id where r.user_id = $1 and d.ends_at > now()", [u.id]),
      q(pool, `select c.drop_id "dropId", c.status, c.expires_at "expiresAt" from claims c join drops d on d.id = c.drop_id where c.user_id = $1 and d.ends_at > now() and (c.status = 'ordered' or (c.status = 'held' and c.expires_at > now()))`, [u.id])]);
    return { reminders: reminders.map((r) => r.drop_id), claims };
  });
  app.get("/v1/notifications", async (req): Promise<Notifications> => {
    const u = await requireUser(req);
    const [items, [n]] = await Promise.all([
      q(pool, `select event_id::text id, title, body, href, read_at is null as unread, created_at "createdAt", (select type from events e where e.id = event_id) as topic from notifications where user_id = $1 order by created_at desc, event_id desc limit 50`, [u.id]),
      q(pool, "select count(*) n from notifications where user_id = $1 and read_at is null", [u.id])]);
    return { items: items.map((i) => ({ ...i, topic: topicOf(i.topic) })), unread: n.n };
  });
  app.post("/v1/notifications/read", async (req) => {
    const u = await requireUser(req);
    await pool.query("update notifications set read_at = now() where user_id = $1 and read_at is null", [u.id]);
    return { ok: true };
  });

  app.get("/v1/push", async (req): Promise<PushSettings> => {
    const u = await requireUser(req);
    return { publicKey: config.VAPID_PUBLIC_KEY ?? null, muted: (await q(pool, "select topic from push_muted where user_id = $1", [u.id])).map((r) => r.topic) };
  });
  const key = z.string().regex(/^[\w-]+=*$/).max(200);
  const Device = z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("web"), token: z.string().max(1000).refine(isPushEndpoint, "This browser’s push service isn’t supported."), keys: z.object({ p256dh: key, auth: key }) }),
    z.object({ kind: z.literal("expo"), token: z.string().max(200).regex(/^Expo(nent)?PushToken\[[\w-]+\]$/) }),
  ]);
  app.post("/v1/push/devices", perPerson(30), async (req) => {
    const u = await requireUser(req), d = Device.parse(req.body);
    // The same phone signed in as someone else moves to that person.
    await pool.query(`insert into devices (user_id, kind, token, keys) values ($1,$2,$3,$4)
      on conflict (token) do update set user_id = excluded.user_id, keys = excluded.keys, seen_at = now()`, [u.id, d.kind, d.token, d.kind === "web" ? d.keys : null]);
    // Ten devices is plenty. Forget the ones unused the longest.
    await pool.query("delete from devices where id in (select id from devices where user_id = $1 order by seen_at desc offset 10)", [u.id]);
    return { ok: true };
  });
  app.post("/v1/push/devices/remove", perPerson(30), async (req) => {
    const u = await requireUser(req), { token } = z.object({ token: z.string().max(1000) }).parse(req.body);
    await pool.query("delete from devices where user_id = $1 and token = $2", [u.id, token]);
    return { ok: true };
  });
  app.post("/v1/push/topics", perPerson(60), async (req) => {
    const u = await requireUser(req), b = z.object({ topic: z.enum(PUSH_TOPICS.map((t) => t.id) as [string, ...string[]]), on: z.boolean() }).parse(req.body);
    await pool.query(b.on ? "delete from push_muted where user_id = $1 and topic = $2" : "insert into push_muted values ($1,$2) on conflict do nothing", [u.id, b.topic]);
    return { ok: true };
  });
  app.post("/v1/push/test", perPerson(5), async (req) => {
    const u = await requireUser(req);
    await tx((c) => emit(c, "push.test", testKey(), u.id, {}));
    return { ok: true };
  });

  app.get("/v1/wallet", async (req): Promise<Wallet> => {
    const u = await requireUser(req);
    const [pendingPaise, availablePaise, pointsPending, pointsReady, gifts, conversions, payouts, [e], [more]] = await Promise.all([
      balance(pool, "user_pending", u.id), balance(pool, "user_available", u.id), balance(pool, "points_pending", u.id), balance(pool, "points_available", u.id),
      q(pool, `select id, shop, amount_paise as "amountPaise", status, created_at as "createdAt" from gift_cards where user_id = $1 order by created_at desc limit 20`, [u.id]),
      q(pool, `select v.id, b.name as "brandName", b.slug as "brandSlug", v.amount_paise as "amountPaise", v.status, v.confirm_at as "confirmAt", v.created_at as "createdAt", k.created_at as "clickedAt", v.refunded_paise as "refundedPaise", v.external_id as "orderRef", v.reward, b.kind = 'partner' as "partner",
          case when v.user_id = $1 then v.cashback_paise else v.sharer_paise end as "rewardPaise", case when v.user_id = $1 then 'buyer' else 'sharer' end as role,
          v.user_id = $1 and (${CAN_DISPUTE}) as "canDispute", exists (select 1 from missing_orders m where m.conversion_id = v.id and m.status = 'escalated') as checking, v.status = 'pending' and v.confirm_at <= now() - interval '2 minutes' as late, b.status = 'suspended' as held, coalesce(p.hand_later and p.handover <> 'done', false) as "notHanded", case when v.user_id = $1 then p.id end as "placeOrderId"
        from conversions v left join orders p on p.click_id = v.click_id join brands b on b.id = v.brand_id join clicks k on k.id = v.click_id where v.user_id = $1 or v.sharer_id = $1 order by v.created_at desc limit 50`, [u.id]),
      q(pool, `select id, amount_paise as "amountPaise", upi, status, created_at as "createdAt" from payouts where user_id = $1 order by created_at desc limit 20`, [u.id]),
      q(pool, `select (select coalesce(sum(cashback_paise),0) from conversions where user_id = $1 and status = 'confirmed' and reward = 'cash')::bigint + (select coalesce(sum(sharer_paise),0) from conversions where sharer_id = $1 and status = 'confirmed')::bigint as n`, [u.id]),
      q(pool, `select (select coalesce(sum(amount_paise), 0) from payouts where user_id = $1 and status = 'paid')::bigint redeemed,
          (select coalesce(sum(v.cashback_paise), 0) from conversions v where v.user_id = $1 and v.reward = 'cash' and v.status <> 'reversed' and exists (select 1 from missing_orders m where m.conversion_id = v.id and m.status = 'escalated'))::bigint disputed,
          (select coalesce(sum(case when user_id = $1 then cashback_paise else sharer_paise end), 0) from conversions where (user_id = $1 or sharer_id = $1) and reward = 'cash' and status = 'reversed')::bigint reversed`, [u.id]),
    ]);
    // A friend's order amount is their business, not the sharer's.
    for (const v of conversions) if (v.role === "sharer") { v.held = false; v.amountPaise = 0; v.refundedPaise = 0; v.orderRef = ""; v.checking = false; v.notHanded = false; }
    return { pendingPaise, availablePaise, earnedPaise: e.n, redeemedPaise: more.redeemed, disputedPaise: more.disputed, reversedPaise: more.reversed, minPayoutPaise: config.minPayoutPaise, conversions, payouts, points: { pendingPaise: pointsPending, availablePaise: pointsReady, gifts } };
  });
  app.get("/v1/my-orders", async (req): Promise<{ orders: MyOrder[]; next: number | null }> => {
    const u = await requireUser(req), { page } = z.object({ page: z.coerce.number().int().min(0).max(400).default(0) }).parse(req.query);
    const rows = await q<MyOrder>(pool, `select coalesce(x.sale_id, x.stall_id) id, b.name "brandName", b.slug "brandSlug", x.channel, x.ref, x.amount_paise "amountPaise", x.refunded_paise "refundedPaise", x.order_status "order", x.payment, x.handover, x.reward_status reward, x.cashback_paise "cashbackPaise", coalesce(x.reward, 'cash') "rewardKind", x.confirm_at "confirmAt",
        exists (select 1 from missing_orders m where m.click_id = x.visit_id and m.status in ('open','escalated')) checking, x.stall_id "stallId", x.at
      from order_book x join brands b on b.id = x.brand_id where x.user_id = $1 order by x.at desc, 1 limit 26 offset $2`, [u.id, page * 25]);
    return { orders: rows.slice(0, 25), next: rows.length > 25 ? page + 1 : null };
  });
  app.post("/v1/orders/:id/dispute", perPerson(10), async (req) => {
    const u = await requireUser(req);
    await disputeOrder(u.id, Id.parse(req.params).id, z.object({ amountPaise: z.number().int().positive("Enter what you paid.").max(1e9).optional(), note: z.string().trim().min(5, "Tell us what happened.").max(300), paymentRef: z.string().trim().max(40, "That reference is too long.").optional() }).parse(req.body));
    return { ok: true };
  });
  app.post("/v1/gifts", perPerson(20), async (req) => {
    const { user: u } = await requireConfirmed(req);
    const key = z.string({ error: "Missing idempotency key." }).min(8).max(100).parse(req.headers["idempotency-key"]);
    const b = z.object({ amountPaise: z.number().int().positive().max(1e7), shop: z.enum(GIFT_CARDS, { error: "Choose a gift card." }) }).parse(req.body);
    return requestGift(u.id, key, b.amountPaise, b.shop);
  });
  // The code is as good as money, so it's shown only when they ask, and only after they prove it's them.
  app.post("/v1/gifts/:id/code", perPerson(20), async (req, reply) => {
    const { user: u } = await requireConfirmed(req), code = await giftCode(u.id, Id.parse(req.params).id);
    reply.header("cache-control", "no-store");
    return { code };
  });
  app.post("/v1/payouts", perPerson(10), async (req) => {
    const { user: u } = await requireConfirmed(req);
    const key = z.string({ error: "Missing idempotency key." }).min(8).max(100).parse(req.headers["idempotency-key"]);
    const b = z.object({ amountPaise: z.number().int().positive().max(1e9), upi: upiId }).parse(req.body);
    return requestPayout(u.id, key, b.amountPaise, b.upi);
  });
}
