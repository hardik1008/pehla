import type { FastifyInstance } from "fastify";
import type { MyDrops, Notifications, Wallet } from "@pehla/shared";
import { z } from "zod";
import { clearSession, currentUser, requireUser, sendCode, sessionToken, setSession, verifyCode } from "../auth";
import { config } from "../config";
import { sha256 } from "../crypto";
import { pool, q } from "../db";
import { claimDrop } from "../drops";
import { HttpError, notFound } from "../errors";
import { balance } from "../ledger";
import { createClick, requestPayout } from "../rewards";

const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.").max(200));
const uuid = z.uuid("That link isn't valid.");
const ref = z.string().max(20).optional();
// Limits follow the person, not the address: a campus shares one.
const person = (r: any) => { const t = sessionToken(r); return t ? `s:${sha256(t).toString("base64url")}` : `ip:${r.ip}`; };
const perPerson = (max: number) => ({ config: { rateLimit: { max, timeWindow: "1 minute", keyGenerator: person } } });
// Also limited per address, so one inbox can't be flooded from many IPs.
const perEmail = (what: string) => ({ config: { rateLimit: { max: 5, timeWindow: "10 minutes", hook: "preHandler" as const, keyGenerator: (r: any) => `${what}:${String(r.body?.email ?? r.ip).trim().toLowerCase().slice(0, 200)}` } } });

// Email and address together, so nobody can lock someone else out. The code itself dies after five wrong guesses.
const perGuesser = { config: { rateLimit: { max: 20, timeWindow: "1 minute", hook: "preHandler" as const, keyGenerator: (r: any) => `verify:${r.ip}:${String(r.body?.email ?? "").trim().toLowerCase().slice(0, 200)}` } } };

export async function userRoutes(app: FastifyInstance) {
  const codesPerAddress = app.createRateLimit({ max: 200, timeWindow: "1 minute", keyGenerator: (r) => `codes:${r.ip}` });
  app.post("/v1/auth/code", perEmail("mail"), async (req) => {
    const l = await codesPerAddress(req);
    if (!l.isAllowed && l.isExceeded) throw new HttpError(429, "slow_down", "Too many sign-ins from this network. Try again in a minute.");
    const b = z.object({ email }).parse(req.body);
    return { ok: true, devCode: await sendCode(b.email) };
  });
  app.post("/v1/auth/verify", perGuesser, async (req, reply) => {
    const b = z.object({ email, code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code.") }).parse(req.body);
    const { user, token } = await verifyCode(b.email, b.code);
    if (req.headers["x-client"] === "mobile") return { user, token };
    setSession(reply, token);
    return { user };
  });
  app.post("/v1/auth/logout", async (req, reply) => {
    const t = sessionToken(req);
    if (t) await pool.query("delete from sessions where token_hash = $1", [sha256(t)]);
    clearSession(reply);
    return { ok: true };
  });
  app.get("/v1/me", async (req) => ({ user: await currentUser(req) }));

  app.post("/v1/clicks", perPerson(60), async (req) => {
    const b = z.object({ offerId: uuid, ref }).parse(req.body);
    return { url: await createClick(b.offerId, await currentUser(req), b.ref) };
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
      q(pool, `select event_id::text id, title, body, href, read_at is null as unread, created_at "createdAt" from notifications where user_id = $1 order by created_at desc, event_id desc limit 50`, [u.id]),
      q(pool, "select count(*) n from notifications where user_id = $1 and read_at is null", [u.id])]);
    return { items, unread: n.n };
  });
  app.post("/v1/notifications/read", async (req) => {
    const u = await requireUser(req);
    await pool.query("update notifications set read_at = now() where user_id = $1 and read_at is null", [u.id]);
    return { ok: true };
  });

  app.get("/v1/wallet", async (req): Promise<Wallet> => {
    const u = await requireUser(req);
    const [pendingPaise, availablePaise, conversions, payouts] = await Promise.all([
      balance(pool, "user_pending", u.id), balance(pool, "user_available", u.id),
      q(pool, `select v.id, b.name as "brandName", b.slug as "brandSlug", v.amount_paise as "amountPaise", v.status, v.confirm_at as "confirmAt", v.created_at as "createdAt",
          case when v.user_id = $1 then v.cashback_paise else v.sharer_paise end as "rewardPaise", case when v.user_id = $1 then 'buyer' else 'sharer' end as role
        from conversions v join brands b on b.id = v.brand_id where v.user_id = $1 or v.sharer_id = $1 order by v.created_at desc limit 50`, [u.id]),
      q(pool, `select id, amount_paise as "amountPaise", upi, status, created_at as "createdAt" from payouts where user_id = $1 order by created_at desc limit 20`, [u.id]),
    ]);
    // A friend's order amount is their business, not the sharer's.
    for (const v of conversions) if (v.role === "sharer") v.amountPaise = 0;
    return { pendingPaise, availablePaise, minPayoutPaise: config.minPayoutPaise, conversions, payouts };
  });
  app.post("/v1/payouts", perPerson(10), async (req) => {
    const u = await requireUser(req);
    const key = z.string({ error: "Missing idempotency key." }).min(8).max(100).parse(req.headers["idempotency-key"]);
    const b = z.object({ amountPaise: z.number().int().positive().max(1e9), upi: z.string().trim().regex(/^[\w.-]{2,60}@[a-zA-Z]{2,30}$/, "Enter a UPI ID like name@bank.") }).parse(req.body);
    return requestPayout(u.id, key, b.amountPaise, b.upi);
  });
}
