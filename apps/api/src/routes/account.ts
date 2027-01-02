import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Security } from "@cashvapas/shared";
import { z } from "zod";
import * as auth from "../auth";
import { config } from "../config";
import { sha256 } from "../crypto";
import { pool, q } from "../db";
import { bad, HttpError } from "../errors";
import { whatsappReady } from "../whatsapp";

const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.").max(200));
// India only: withdrawals go to UPI, and it shuts out fraud that runs up message bills on foreign numbers.
const phone = z.string().transform((s) => s.replace(/[\s()-]/g, "").replace(/^(?:\+?91|0)?(?=[6-9]\d{9}$)/, "+91")).pipe(z.string().regex(/^\+91[6-9]\d{9}$/, "Enter a 10-digit Indian mobile number."));
const Who = z.union([z.object({ phone }).strict(), z.object({ email }).strict()], { error: (i) => { const v = i.input as any; return v?.phone !== undefined ? "Enter a 10-digit Indian mobile number." : "Enter a valid email address."; } });
const challengeId = z.uuid("Ask for a new code.");
const Code = z.object({ challengeId, code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code."), whatsapp: z.boolean().default(false) });
const Passkey = z.object({ challengeId, response: z.object({ id: z.string().max(1500) }).loose() });

export async function accountRoutes(app: FastifyInstance) {
  // Each code also has its own five-guess limit, and each inbox a daily one. These stop floods from one network,
  // set high enough for a campus that shares an address.
  const perAddress = app.createRateLimit({ max: 200, timeWindow: "1 minute", keyGenerator: (r) => `auth:${r.ip}` });
  const guard = async (req: FastifyRequest) => { const l = await perAddress(req); if (!l.isAllowed && l.isExceeded) throw new HttpError(429, "slow_down", "Too many tries from this network. Wait a minute."); };
  const finish = (req: FastifyRequest, reply: FastifyReply, r: { user: unknown; token: string }) => {
    if (req.headers["x-client"] === "mobile") return r;
    auth.setSession(reply, r.token);
    return { user: r.user };
  };
  app.addHook("onRequest", async (_req, reply) => { reply.header("cache-control", "no-store"); });

  app.get("/v1/me", async (req) => ({ user: await auth.currentUser(req), phoneLogin: auth.phoneLoginOn, autoLogin: !!config.AUTO_LOGIN }));
  app.post("/v1/auth/code", async (req) => { await guard(req); return auth.sendCode(Who.parse(req.body), "login", null, req.ip); });
  app.post("/v1/auth/verify", async (req, reply) => {
    await guard(req);
    const b = Code.parse(req.body);
    return finish(req, reply, await auth.signInWithCode(req, b.challengeId, b.code, b.whatsapp));
  });
  app.post("/v1/auth/passkey/options", async (req) => { await guard(req); return auth.passkeyLoginOptions(); });
  app.post("/v1/auth/passkey", async (req, reply) => {
    await guard(req);
    const b = Passkey.parse(req.body);
    return finish(req, reply, (await auth.usePasskey(req, b.challengeId, b.response, null))!);
  });
  app.post("/v1/auth/logout", async (req, reply) => {
    const t = auth.sessionToken(req);
    if (t) await pool.query("delete from sessions where token_hash = $1", [sha256(t)]);
    auth.clearSession(reply);
    return { ok: true };
  });

  app.post("/v1/auth/confirm/code", async (req) => auth.sendConfirmCode(await auth.requireSession(req), req.ip));
  app.post("/v1/auth/confirm", async (req) => { const s = await auth.requireSession(req), b = Code.parse(req.body); await auth.confirmWithCode(s, b.challengeId, b.code); return { ok: true }; });
  app.post("/v1/auth/confirm/passkey", async (req) => { const s = await auth.requireSession(req), b = Passkey.parse(req.body); await auth.usePasskey(req, b.challengeId, b.response, s); return { ok: true }; });

  app.post("/v1/account/link/code", async (req) => { await guard(req); const s = await auth.requireConfirmed(req); return auth.sendCode(Who.parse(req.body), "link", s.user.id, req.ip); });
  app.post("/v1/account/link", async (req) => { const s = await auth.requireConfirmed(req), b = Code.parse(req.body); return { user: await auth.link(s, b.challengeId, b.code, b.whatsapp) }; });
  app.post("/v1/account/whatsapp", async (req) => {
    const u = await auth.requireUser(req), { on } = z.object({ on: z.boolean() }).parse(req.body);
    if (on && !u.phone) throw bad("no_phone", "Add your WhatsApp number first.");
    await pool.query("update users set whatsapp_at = case when $2 then coalesce(whatsapp_at, now()) end where id = $1", [u.id, on]);
    return { ok: true };
  });
  app.get("/v1/account/security", async (req): Promise<Security> => {
    const s = await auth.requireSession(req);
    const [passkeys, sessions] = await Promise.all([
      q(pool, `select id, name, created_at "createdAt", used_at "usedAt" from passkeys where user_id = $1 order by created_at`, [s.user.id]),
      q(pool, `select id, label, created_at "createdAt", seen_at "seenAt", id = $2 as current from sessions where user_id = $1 and expires_at > now() and seen_at > now() - interval '14 days' order by (id = $2) desc, seen_at desc limit 50`, [s.user.id, s.id])]);
    return { passkeys, sessions, whatsappReady };
  });
  app.post("/v1/account/passkeys/options", async (req) => auth.passkeyAddOptions(await auth.requireConfirmed(req)));
  app.post("/v1/account/passkeys", async (req) => { const s = await auth.requireConfirmed(req), b = Passkey.parse(req.body); await auth.addPasskey(req, s, b.challengeId, b.response); return { ok: true }; });
  app.post("/v1/account/passkeys/remove", async (req) => { const s = await auth.requireConfirmed(req); await auth.removePasskey(s, z.object({ id: z.string().max(1500) }).parse(req.body).id); return { ok: true }; });
  // Signing other devices out never needs confirming: someone in trouble should be able to do it at once.
  app.post("/v1/account/sessions/revoke", async (req) => {
    const s = await auth.requireSession(req), { id } = z.object({ id: z.uuid().nullable() }).parse(req.body);
    await pool.query("delete from sessions where user_id = $1 and id <> $2 and ($3::uuid is null or id = $3)", [s.user.id, s.id, id]);
    if (!id) await pool.query("delete from devices where user_id = $1", [s.user.id]); // and stop their notifications
    return { ok: true };
  });
}
