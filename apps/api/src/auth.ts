import type { FastifyReply, FastifyRequest } from "fastify";
import type { User } from "@pehla/shared";
import { randomInt } from "node:crypto";
import nodemailer from "nodemailer";
import { config, isProd } from "./config";
import { keyed, same, sha256, token } from "./crypto";
import { pool, q, tx } from "./db";
import { bad, HttpError } from "./errors";

const DAYS = 30;
const mailer = config.SMTP_URL ? nodemailer.createTransport(config.SMTP_URL) : null;
export const toUser = (r: any): User => ({ id: r.id, email: r.email, name: r.name, role: r.role, isMember: r.is_member, refCode: r.ref_code });

export async function sendCode(email: string) {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await pool.query(`insert into login_codes (email, code_hash, expires_at) values ($1,$2, now() + interval '10 minutes')
    on conflict (email) do update set code_hash = excluded.code_hash, attempts = 0, expires_at = excluded.expires_at`, [email, keyed(`${email}:${code}`)]);
  if (mailer) await mailer.sendMail({ from: config.MAIL_FROM, to: email, subject: `${code} is your Pehla code`, text: `Your sign-in code is ${code}. It works for 10 minutes.\n\nIf you didn't ask for it, ignore this email.` });
  return isProd ? undefined : code;
}

export async function verifyCode(email: string, code: string): Promise<{ user: User; token: string }> {
  // Count the attempt in its own statement first, so parallel guesses can't share one.
  const [row] = await q(pool, `update login_codes set attempts = attempts + 1 where email = $1 and expires_at > now() and attempts < 5 returning code_hash`, [email]);
  if (!row || !same(row.code_hash, keyed(`${email}:${code}`))) throw bad("wrong_code", "That code is wrong or has expired. Request a new one if it keeps failing.");
  return tx(async (c) => {
    const used = await c.query("delete from login_codes where email = $1 and code_hash = $2", [email, row.code_hash]);
    if (!used.rowCount) throw bad("wrong_code", "That code was already used. Request a new one.");
    const isMember = config.MEMBER_DOMAINS.includes(email.split("@")[1]!);
    const role = config.ADMIN_EMAILS.includes(email) ? "admin" : "user";
    const [u] = await q(c, `insert into users (email, name, role, is_member, ref_code) values ($1,$2,$3,$4,$5)
      on conflict (email) do update set role = excluded.role, is_member = excluded.is_member returning *`,
      [email, email.split("@")[0], role, isMember, token(6)]);
    const t = token();
    await c.query(`insert into sessions (token_hash, user_id, expires_at) values ($1,$2, now() + make_interval(days => $3))`, [sha256(t), u.id, DAYS]);
    return { user: toUser(u), token: t };
  });
}

const cookie = { path: "/", httpOnly: true, sameSite: "lax", secure: isProd } as const;
export const setSession = (r: FastifyReply, t: string) => r.setCookie("sid", t, { ...cookie, maxAge: DAYS * 86400 });
export const clearSession = (r: FastifyReply) => r.clearCookie("sid", cookie);
const bearer = (req: FastifyRequest) => req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
export const sessionToken = (req: FastifyRequest) => bearer(req) ?? req.cookies.sid;

export async function currentUser(req: FastifyRequest): Promise<User | null> {
  const t = sessionToken(req);
  if (!t) return null;
  const [u] = await q(pool, "select u.* from sessions s join users u on u.id = s.user_id where s.token_hash = $1 and s.expires_at > now()", [sha256(t)]);
  return u ? toUser(u) : null;
}
export async function requireUser(req: FastifyRequest): Promise<User> {
  const u = await currentUser(req);
  if (!u) throw new HttpError(401, "signed_out", "Sign in to continue.");
  return u;
}
export async function requireAdmin(req: FastifyRequest): Promise<User> {
  const u = await requireUser(req);
  if (u.role !== "admin") throw new HttpError(403, "forbidden", "This page is for the Pehla team.");
  return u;
}
/** Cookie sessions only accept writes that come from our own site. */
export function checkOrigin(req: FastifyRequest) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method) || bearer(req) || !req.cookies.sid) return;
  if (req.headers.origin && req.headers.origin !== config.WEB_ORIGIN) throw new HttpError(403, "bad_origin", "Request blocked.");
}
