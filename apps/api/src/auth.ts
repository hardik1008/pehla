import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from "@simplewebauthn/server";
import type { FastifyReply, FastifyRequest } from "fastify";
import { staffCan, type StaffCan, type StaffLevel, type User } from "@cashvapas/shared";
import { randomInt } from "node:crypto";
import type { PoolClient } from "pg";
import { config, isProd } from "./config";
import { keyed, same, sha256, token } from "./crypto";
import { pool, q, tx } from "./db";
import { bad, conflict, HttpError } from "./errors";
import { emit } from "./events";
import { sendMail } from "./mail";
import { sendWhatsappCode, whatsappReady } from "./whatsapp";

const SESSION_DAYS = 30, IDLE_DAYS = 14, ADMIN_HOURS = 12, CONFIRM_MINUTES = 10;
export type Identifier = { email: string } | { phone: string };
const idOf = (i: Identifier) => ("email" in i ? i.email : i.phone);
/** Worked out on every request, so someone who is taken off the team loses access at once, however they signed in. */
export const staffLevel = (r: { email: string | null; staff: string | null }): StaffLevel | null => r.email && config.ADMIN_EMAILS.includes(r.email) ? "super" : (r.staff as StaffLevel | null);
export const toUser = (r: any): User => ({ id: r.id, email: r.email, phone: r.phone, whatsapp: !!r.whatsapp_at, name: r.name, role: staffLevel(r) ? "admin" : "user", staff: staffLevel(r), isMember: r.is_member, refCode: r.ref_code });
export const phoneLoginOn = whatsappReady || !isProd;

// ---- one-time codes ----
const codeHash = (id: string, code: string) => keyed(`${id}:${code}`);
export async function sendCode(to: Identifier, purpose: "login" | "confirm" | "link", userId: string | null = null, ip = "") {
  const identifier = idOf(to);
  if ("phone" in to && !phoneLoginOn) throw bad("no_whatsapp", "WhatsApp codes aren’t available right now. Use your email.");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const id = await tx(async (c) => {
    // Counted in the database, so the limit holds across servers and restarts.
    await c.query("select pg_advisory_xact_lock(hashtextextended($1, 7))", [identifier]);
    const from = keyed(`from:${ip}`);
    // Each sender has their own allowance, so a stranger can't use up yours. The higher limits stop someone filling an inbox from many places.
    const [n] = await q(c, `select count(*) as "all", count(*) filter (where asked_from = $2) as day, count(*) filter (where created_at > now() - interval '10 minutes') as burst, count(*) filter (where asked_from = $2 and created_at > now() - interval '10 minutes') as recent
      from auth_challenges where identifier = $1 and created_at > now() - interval '1 day'`, [identifier, from]);
    if (n.recent >= 5 || n.day >= 20 || n.burst >= 15 || n.all >= 60) throw new HttpError(429, "slow_down", n.day >= 20 || n.all >= 60 ? "You’ve asked for a lot of codes today. Try again tomorrow, or sign in another way." : "Too many codes. Wait ten minutes and try again.");
    const [r] = await q(c, `insert into auth_challenges (purpose, identifier, user_id, secret, expires_at, asked_from) values ($1,$2,$3,'', now() + interval '10 minutes', $4) returning id`, [purpose, identifier, userId, from]);
    await c.query("update auth_challenges set secret = $2 where id = $1", [r.id, codeHash(r.id, code)]);
    return r.id as string;
  });
  try {
    if ("phone" in to) { if (whatsappReady) await sendWhatsappCode(to.phone, code); }
    else await sendMail(to.email, `${code} is your Cashvapas code`, `Your code is ${code}. It works for 10 minutes, only in the browser or app where you asked for it.\n\nCashvapas will never ask you for this code by phone or message. If you didn't ask for it, ignore this email.`);
  } catch { throw new HttpError(502, "not_sent", "phone" in to ? "We couldn’t reach that number on WhatsApp. Check it, or use your email." : "We couldn’t send the email. Try again in a moment."); }
  return { challengeId: id, devCode: isProd ? undefined : code };
}
/** Uses up a code and returns what it proves. */
async function checkCode(challengeId: string, code: string, purpose: string, userId: string | null): Promise<Identifier> {
  // Count the guess in its own statement first, so parallel guesses can't share one.
  const [c] = await q(pool, `update auth_challenges set attempts = attempts + 1 where id = $1 and purpose = $2 and user_id is not distinct from $3 and not used and attempts < 5 and expires_at > now() returning identifier, secret`, [challengeId, purpose, userId]);
  if (!c || !same(c.secret, codeHash(challengeId, code))) throw bad("wrong_code", "That code is wrong or has expired. Ask for a new one if it keeps failing.");
  if (!(await pool.query("update auth_challenges set used = true where id = $1 and not used", [challengeId])).rowCount) throw bad("wrong_code", "That code was already used. Ask for a new one.");
  return c.identifier.startsWith("+") ? { phone: c.identifier } : { email: c.identifier };
}
async function fromEmail(c: PoolClient, email: string) {
  const domain = email.split("@")[1]!, [d] = await q(c, "select campus_id from campus_domains where domain = $1", [domain]);
  return { campusId: (d?.campus_id ?? null) as string | null, isMember: !!d || config.MEMBER_DOMAINS.includes(domain), role: config.ADMIN_EMAILS.includes(email) ? "admin" : "user" };
}

// ---- sessions ----
function deviceLabel(req: FastifyRequest) {
  const ua = req.headers["user-agent"] ?? "", find = (o: Record<string, string>) => Object.entries(o).find(([k]) => new RegExp(k).test(ua))?.[1];
  const os = find({ "iPhone|iOS|CFNetwork": "iPhone", iPad: "iPad", "Android|okhttp": "Android", Windows: "Windows", "Mac OS": "Mac", Linux: "Linux" }) ?? "Unknown device";
  return req.headers["x-client"] === "mobile" ? `Cashvapas app on ${os}` : `${find({ "Edg/": "Edge", "OPR/": "Opera", "SamsungBrowser": "Samsung Internet", "Firefox/|FxiOS": "Firefox", "Chrome/|CriOS": "Chrome", "Safari/": "Safari" }) ?? "Browser"} on ${os}`;
}
async function openSession(c: PoolClient, req: FastifyRequest, u: any, passkey: boolean) {
  if (u.blocked_at) throw new HttpError(403, "blocked", "This account is closed to new sign-ins. Contact the Cashvapas team.");
  const t = token(), label = deviceLabel(req);
  const [before] = await q(c, "select 1 from sessions where user_id = $1 limit 1", [u.id]);
  const [s] = await q(c, `insert into sessions (token_hash, user_id, expires_at, label, confirmed_at, passkey) values ($1,$2, now() + make_interval(hours => $3), $4, now(), $5) returning id`,
    [sha256(t), u.id, staffLevel(u) ? ADMIN_HOURS : SESSION_DAYS * 24, label, passkey]);
  if (before) await emit(c, "security.login", s.id, u.id, { device: label });
  return { user: toUser(u), token: t };
}
export async function signInWithCode(req: FastifyRequest, challengeId: string, code: string, whatsapp: boolean) {
  return signInAs(req, await checkCode(challengeId, code, "login", null), whatsapp);
}
/** Only for someone who has already proved who they are, or for AUTO_LOGIN in development. */
export async function signInAs(req: FastifyRequest, who: Identifier, whatsapp = false) {
  return tx(async (c) => {
    const ref = token(6), is = "email" in who ? await fromEmail(c, who.email) : null;
    const [u] = "email" in who
      ? await q(c, `insert into users (email, name, role, is_member, ref_code, campus_id) values ($1,$2,$3,$4,$5,$6) on conflict (email) do update set role = excluded.role, is_member = excluded.is_member, campus_id = excluded.campus_id returning *`,
        [who.email, who.email.split("@")[0], is!.role, is!.isMember, ref, is!.campusId])
      : await q(c, `insert into users (phone, name, ref_code, whatsapp_at) values ($1,'Shopper',$2, case when $3 then now() end) on conflict (phone) do update set whatsapp_at = case when $3 then coalesce(users.whatsapp_at, now()) else users.whatsapp_at end returning *`, [who.phone, ref, whatsapp]);
    return openSession(c, req, u, false);
  });
}
/** The account behind an email, made now if there isn't one. Only someone who can read that inbox can ever sign in to it. */
export async function accountFor(c: PoolClient, email: string): Promise<string> {
  const is = await fromEmail(c, email);
  await c.query("insert into users (email, name, role, is_member, ref_code, campus_id) values ($1,$2,$3,$4,$5,$6) on conflict (email) do nothing", [email, email.split("@")[0], is.role, is.isMember, token(6), is.campusId]);
  const [u] = await q(c, "select id, blocked_at from users where email = $1", [email]);
  if (u.blocked_at) throw conflict("blocked", "That account is blocked. Unblock it under People first.");
  return u.id;
}
// The prefix stops subdomains from planting a cookie. Browsers share cookies between ports, so on one computer
// each app needs its own name, or signing in to one would sign you out of another.
const OWN_COOKIE: Record<string, string> = { [new URL(config.ADMIN_ORIGIN).host]: "admin_sid", [new URL(config.BUSINESS_ORIGIN).host]: "business_sid" };
const cookieName = (req: FastifyRequest) => isProd ? "__Host-sid" : (config.AUTO_LOGIN && OWN_COOKIE[String(req.headers["x-forwarded-host"])]) || "sid";
const cookie = { path: "/", httpOnly: true, sameSite: "lax", secure: isProd } as const;
export const setSession = (r: FastifyReply, t: string) => r.setCookie(cookieName(r.request), t, { ...cookie, maxAge: SESSION_DAYS * 86400 });
export const clearSession = (r: FastifyReply) => r.clearCookie(cookieName(r.request), cookie);
const bearer = (req: FastifyRequest) => req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
export const sessionToken = (req: FastifyRequest) => bearer(req) ?? req.cookies[cookieName(req)];

export type Session = { id: string; user: User; confirmed: boolean; passkey: boolean };
const seen = new WeakMap<FastifyRequest, Promise<Session | null>>();
export function currentSession(req: FastifyRequest): Promise<Session | null> {
  const t = sessionToken(req);
  if (!t) return Promise.resolve(null);
  let s = seen.get(req);
  if (!s) seen.set(req, s = (async () => {
    const [r] = await q(pool, `select u.*, s.id sid, s.passkey, s.confirmed_at > now() - make_interval(mins => $2) as confirmed, s.seen_at < now() - interval '1 hour' as stale, s.created_at < now() - make_interval(hours => $4) as old
      from sessions s join users u on u.id = s.user_id where s.token_hash = $1 and u.blocked_at is null and s.expires_at > now() and s.seen_at > now() - make_interval(days => $3)`, [sha256(t), CONFIRM_MINUTES, IDLE_DAYS, ADMIN_HOURS]);
    // A session from before they joined the team can be a month long. Team ones never are.
    if (!r || (r.old && staffLevel(r))) return null;
    if (r.stale) await pool.query("update sessions set seen_at = now() where id = $1", [r.sid]);
    return { id: r.sid, user: toUser(r), confirmed: r.confirmed, passkey: r.passkey };
  })());
  return s;
}
export const currentUser = async (req: FastifyRequest) => (await currentSession(req))?.user ?? null;
export async function requireSession(req: FastifyRequest): Promise<Session> {
  const s = await currentSession(req);
  if (!s) throw new HttpError(401, "signed_out", "Sign in to continue.");
  return s;
}
export const requireUser = async (req: FastifyRequest) => (await requireSession(req)).user;
/** For money and account changes: a stolen, still-open session isn't enough. */
export async function requireConfirmed(req: FastifyRequest): Promise<Session> {
  const s = await requireSession(req);
  if (!s.confirmed) throw new HttpError(403, "confirm_identity", "Confirm it’s you to continue.");
  return s;
}
const hasPasskey = async (userId: string) => !!(await q(pool, "select 1 from passkeys where user_id = $1 limit 1", [userId])).length;
/** Every admin route names what it needs. "any" is for what the whole team sees. */
export async function requireStaff(req: FastifyRequest, can: StaffCan | "any"): Promise<User & { staff: StaffLevel }> {
  const s = await requireSession(req), level = s.user.staff;
  if (!level) throw new HttpError(403, "forbidden", "This page is for the Cashvapas team.");
  if (!s.passkey) {
    if (await hasPasskey(s.user.id)) throw new HttpError(403, "passkey_required", "Admins sign in with a passkey. Sign out, then use yours.");
    if (isProd) throw new HttpError(403, "passkey_required", "Admins need a passkey. Add one to continue.");
  }
  if (can !== "any" && !staffCan(level, can)) throw new HttpError(403, "role", "Your role on the team doesn’t include this. Ask a super admin.");
  return { ...s.user, staff: level };
}
/** For admin actions that move money or lock someone out. */
export async function requireStaffConfirmed(req: FastifyRequest, can: StaffCan): Promise<User> { const u = await requireStaff(req, can); await requireConfirmed(req); return u; }
/** Some stores don't allow their links in a mobile app. */
export const fromApp = (req: FastifyRequest) => req.headers["x-client"] === "mobile";
/** Cookie sessions only accept writes that come from our own site. */
export function checkOrigin(req: FastifyRequest) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method) || bearer(req) || !req.cookies[cookieName(req)]) return;
  // Admin actions only count from the admin app, so a flaw in a public app can't reach them.
  const from = req.headers.origin, fromPublic = from === config.WEB_ORIGIN || from === config.BUSINESS_ORIGIN;
  if (from !== config.ADMIN_ORIGIN && (!fromPublic || req.url.startsWith("/v1/admin"))) throw new HttpError(403, "bad_origin", "Request blocked.");
}

// ---- confirming and linking ----
export async function sendConfirmCode(s: Session, ip = "") {
  const u = s.user, to: Identifier = u.email && !(u.phone && whatsappReady) ? { email: u.email } : u.phone && phoneLoginOn ? { phone: u.phone } : { email: u.email! };
  const r = await sendCode(to, "confirm", u.id, ip);
  return { ...r, sentTo: "phone" in to ? `WhatsApp number ending ${to.phone.slice(-4)}` : to.email };
}
export async function confirmWithCode(s: Session, challengeId: string, code: string) {
  await checkCode(challengeId, code, "confirm", s.user.id);
  await pool.query("update sessions set confirmed_at = now() where id = $1", [s.id]);
}
export async function link(s: Session, challengeId: string, code: string, whatsapp: boolean): Promise<User> {
  const who = await checkCode(challengeId, code, "link", s.user.id);
  try {
    return await tx(async (c) => {
      const is = "email" in who ? await fromEmail(c, who.email) : null;
      const [u] = "email" in who
        ? await q(c, "update users set email = $2, is_member = $3, role = $4, campus_id = $5 where id = $1 and email is null returning *", [s.user.id, who.email, is!.isMember, is!.role, is!.campusId])
        : await q(c, "update users set phone = $2, whatsapp_at = case when $3 then now() end where id = $1 and phone is null returning *", [s.user.id, who.phone, whatsapp]);
      if (!u) throw conflict("already_set", "Your account already has one. Contact the Cashvapas team to change it.");
      await emit(c, "security.changed", challengeId, u.id, { what: "email" in who ? `${who.email} was added` : `A number ending ${who.phone.slice(-4)} was added` });
      return toUser(u);
    });
  } catch (e: any) { if (e.code === "23505") throw conflict("taken", "That already belongs to another Cashvapas account."); throw e; }
}

// ---- passkeys ----
const rpID = new URL(config.WEB_ORIGIN).hostname, ORIGINS = [config.WEB_ORIGIN, config.BUSINESS_ORIGIN, config.ADMIN_ORIGIN];
async function saveChallenge(purpose: "passkey_login" | "passkey_add", challenge: string, userId: string | null) {
  return (await q(pool, "insert into auth_challenges (purpose, user_id, secret, expires_at) values ($1,$2,$3, now() + interval '5 minutes') returning id", [purpose, userId, Buffer.from(challenge)]))[0].id as string;
}
async function takeChallenge(id: string, purpose: string, userId: string | null): Promise<string> {
  const [c] = await q(pool, "update auth_challenges set used = true where id = $1 and purpose = $2 and user_id is not distinct from $3 and not used and expires_at > now() returning secret", [id, purpose, userId]);
  if (!c) throw bad("expired", "That took too long. Try again.");
  return c.secret.toString();
}
const refused = () => bad("passkey_failed", "That passkey didn’t work. Try again, or use a code.");
async function checkPasskeyChange(s: Session) {
  // Otherwise anyone who got into an admin's inbox could add their own passkey.
  if (s.user.role === "admin" && !s.passkey && (await hasPasskey(s.user.id))) throw new HttpError(403, "passkey_required", "Sign in with your existing passkey first.");
}
export async function passkeyAddOptions(s: Session) {
  await checkPasskeyChange(s);
  const mine = await q(pool, "select id, transports from passkeys where user_id = $1", [s.user.id]);
  const options = await generateRegistrationOptions({ rpName: "Cashvapas", rpID, userName: s.user.email ?? s.user.phone!, userID: new Uint8Array(Buffer.from(s.user.id)), attestationType: "none", excludeCredentials: mine, authenticatorSelection: { residentKey: "required", userVerification: "required" } });
  return { challengeId: await saveChallenge("passkey_add", options.challenge, s.user.id), options };
}
export async function addPasskey(req: FastifyRequest, s: Session, challengeId: string, response: any) {
  await checkPasskeyChange(s);
  const expectedChallenge = await takeChallenge(challengeId, "passkey_add", s.user.id);
  const v = await verifyRegistrationResponse({ response, expectedChallenge, expectedOrigin: ORIGINS, expectedRPID: rpID, requireUserVerification: true }).catch(() => null);
  if (!v?.verified || !v.registrationInfo) throw refused();
  const k = v.registrationInfo.credential, name = deviceLabel(req);
  await tx(async (c) => {
    const r = await c.query("insert into passkeys (id, user_id, public_key, counter, transports, name) values ($1,$2,$3,$4,$5,$6) on conflict do nothing", [k.id, s.user.id, Buffer.from(k.publicKey), k.counter, k.transports ?? [], name]);
    if (!r.rowCount) throw conflict("exists", "That passkey is already on an account.");
    // They just used it, so this session now counts as signed in with a passkey.
    await c.query("update sessions set passkey = true, confirmed_at = now() where id = $1", [s.id]);
    await emit(c, "security.changed", challengeId, s.user.id, { what: `A passkey was added from ${name}` });
  });
}
export async function removePasskey(s: Session, id: string) {
  await checkPasskeyChange(s);
  await tx(async (c) => { if ((await c.query("delete from passkeys where id = $1 and user_id = $2", [id, s.user.id])).rowCount) await emit(c, "security.changed", `${id}:${Date.now()}`, s.user.id, { what: "A passkey was removed" }); });
}
export async function passkeyLoginOptions() {
  const options = await generateAuthenticationOptions({ rpID, userVerification: "required" });
  return { challengeId: await saveChallenge("passkey_login", options.challenge, null), options };
}
/** Signs in, or confirms the current session when one is given. */
export async function usePasskey(req: FastifyRequest, challengeId: string, response: any, confirming: Session | null) {
  const expectedChallenge = await takeChallenge(challengeId, "passkey_login", null);
  const [k] = await q(pool, "select * from passkeys where id = $1", [String(response?.id)]);
  if (!k || (confirming && confirming.user.id !== k.user_id)) throw refused();
  const v = await verifyAuthenticationResponse({ response, expectedChallenge, expectedOrigin: ORIGINS, expectedRPID: rpID, requireUserVerification: true,
    credential: { id: k.id, publicKey: new Uint8Array(k.public_key), counter: k.counter, transports: k.transports } }).catch(() => null);
  if (!v?.verified) throw refused();
  return tx(async (c) => {
    await c.query("update passkeys set counter = $2, used_at = now() where id = $1", [k.id, v.authenticationInfo.newCounter]);
    if (confirming) { await c.query("update sessions set confirmed_at = now(), passkey = true where id = $1", [confirming.id]); return null; }
    const [u] = await q(c, "select * from users where id = $1", [k.user_id]);
    return openSession(c, req, u, true);
  });
}
