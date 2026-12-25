import type { FastifyInstance } from "fastify";
import type { Wallet } from "@pehla/shared";
import { z } from "zod";
import { clearSession, currentUser, requireUser, sendCode, sessionToken, setSession, verifyCode } from "../auth";
import { config } from "../config";
import { sha256 } from "../crypto";
import { pool, q } from "../db";
import { balance } from "../ledger";
import { createClick, requestPayout } from "../rewards";

const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.").max(200));
const uuid = z.uuid("That link isn't valid.");
const ref = z.string().max(20).optional();
const strict = { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } };
// Also limited per address, so one inbox can't be flooded from many IPs.
const perEmail = { config: { rateLimit: { max: 5, timeWindow: "10 minutes", hook: "preHandler" as const, keyGenerator: (r: any) => `mail:${String(r.body?.email ?? r.ip).trim().toLowerCase().slice(0, 200)}` } } };

export async function userRoutes(app: FastifyInstance) {
  app.post("/v1/auth/code", perEmail, async (req) => {
    const b = z.object({ email }).parse(req.body);
    return { ok: true, devCode: await sendCode(b.email) };
  });
  app.post("/v1/auth/verify", strict, async (req, reply) => {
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

  app.post("/v1/clicks", { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, async (req) => {
    const b = z.object({ offerId: uuid, ref }).parse(req.body);
    return { url: await createClick(b.offerId, await currentUser(req), b.ref) };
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
  app.post("/v1/payouts", strict, async (req) => {
    const u = await requireUser(req);
    const key = z.string({ error: "Missing idempotency key." }).min(8).max(100).parse(req.headers["idempotency-key"]);
    const b = z.object({ amountPaise: z.number().int().positive().max(1e9), upi: z.string().trim().regex(/^[\w.-]{2,60}@[a-zA-Z]{2,30}$/, "Enter a UPI ID like name@bank.") }).parse(req.body);
    return requestPayout(u.id, key, b.amountPaise, b.upi);
  });
}
