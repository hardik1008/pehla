import { randomBytes } from "node:crypto";
import * as webpush from "web-push";
import { config } from "./config";
import { pool, q } from "./db";
import { render } from "./events";

export type Message = { title: string; body: string; href: string; tag: string };
export type Target = { kind: "web" | "expo"; token: string; keys: { p256dh: string; auth: string } | null };
/** gone: the device unsubscribed or uninstalled, so forget it. */
export type Result = { ok: true; ticket?: string } | { ok: false; gone: boolean; error: string };
export type Sender = (batch: { target: Target; message: Message }[]) => Promise<Result[]>;

const failed = (e: any, gone = false): Result => ({ ok: false, gone, error: String(e?.message ?? e).slice(0, 300) });

const sendWeb: Sender = (batch) => Promise.all(batch.map(async ({ target, message }): Promise<Result> => {
  if (!config.VAPID_PUBLIC_KEY || !config.VAPID_PRIVATE_KEY) return failed("VAPID keys are not set");
  try {
    await webpush.sendNotification({ endpoint: target.token, keys: target.keys! }, JSON.stringify(message), {
      TTL: 6 * 3600, urgency: "high", timeout: 10_000,
      vapidDetails: { subject: config.WEB_PUSH_CONTACT, publicKey: config.VAPID_PUBLIC_KEY, privateKey: config.VAPID_PRIVATE_KEY },
    });
    return { ok: true };
  } catch (e: any) { return failed(e, e.statusCode === 404 || e.statusCode === 410); }
}));

async function expo(path: string, body: unknown) {
  const res = await fetch(`https://exp.host/--/api/v2/push/${path}`, {
    method: "POST", signal: AbortSignal.timeout(10_000), body: JSON.stringify(body),
    headers: { "content-type": "application/json", accept: "application/json", ...(config.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${config.EXPO_ACCESS_TOKEN}` } : {}) },
  });
  if (!res.ok) throw new Error(`Expo push ${res.status}`);
  return ((await res.json()) as any).data;
}
const sendExpo: Sender = async (batch) => {
  if (!batch.length) return [];
  try {
    const tickets: any[] = await expo("send", batch.map(({ target, message: m }) => ({ to: target.token, title: m.title, body: m.body, data: { href: m.href }, sound: "default", channelId: "default", priority: "high", ttl: 6 * 3600 })));
    return batch.map((_, i) => { const t = tickets[i]; return t?.status === "ok" ? { ok: true, ticket: t.id } : failed(t?.message ?? "no ticket", t?.details?.error === "DeviceNotRegistered"); });
  } catch (e) { return batch.map(() => failed(e)); }
};
const senders = { web: sendWeb, expo: sendExpo };

const MAX_ATTEMPTS = 5;
/** Lease, send, record. A crash between the last two can repeat a notification; its tag makes browsers replace rather than stack it. */
export async function deliverPush(send: Record<Target["kind"], Sender> = senders, limit = 100): Promise<number> {
  const rows = await q(pool, `with due as (select event_id, device_id from push_deliveries where status = 'waiting' and next_at <= now() order by next_at limit $1 for update skip locked)
    update push_deliveries p set attempts = p.attempts + 1, next_at = now() + interval '5 minutes' from due, events e, devices d
    where p.event_id = due.event_id and p.device_id = due.device_id and e.id = p.event_id and d.id = p.device_id
    returning p.event_id, p.device_id, p.attempts, e.type, e.data, d.kind, d.token, d.keys,
      e.user_id = d.user_id as same_person, e.created_at < now() - interval '2 days' or (e.type = 'drop.soon' and (e.data->>'startsAt')::timestamptz < now() - interval '30 minutes') as stale`, [limit]);
  const skip = rows.filter((r) => !r.same_person || r.stale), live = rows.filter((r) => r.same_person && !r.stale);
  const set = (r: any, sql: string, ...v: unknown[]) => pool.query(`update push_deliveries set ${sql} where event_id = $1 and device_id = $2`, [r.event_id, r.device_id, ...v]);
  await Promise.all(skip.map((r) => set(r, "status = 'skipped'")));
  await Promise.all((["web", "expo"] as const).map(async (kind) => {
    const mine = live.filter((r) => r.kind === kind);
    if (!mine.length) return;
    const results = await send[kind](mine.map((r) => ({ target: { kind, token: r.token, keys: r.keys }, message: { ...render(r.type, r.data), tag: `e${r.event_id}` } })));
    await Promise.all(mine.map((r, i) => {
      const x = results[i]!;
      if (x.ok) return set(r, "status = 'sent', ticket = $3, next_at = now() + interval '15 minutes'", x.ticket ?? null);
      if (x.gone) return pool.query("delete from devices where id = $1 and token = $2", [r.device_id, r.token]);
      return set(r, "status = case when attempts >= $3 then 'dead' else 'waiting' end, last_error = $4, next_at = now() + make_interval(secs => $5)", MAX_ATTEMPTS, x.error, 2 ** r.attempts * 15);
    }));
  }));
  return rows.length;
}
/** Expo accepts a message first and learns later whether Apple or Google delivered it. */
export async function checkReceipts(ask: (ids: string[]) => Promise<Record<string, any>> = (ids) => expo("getReceipts", { ids })) {
  const rows = await q(pool, "select event_id, device_id, ticket from push_deliveries where ticket is not null and next_at <= now() limit 300");
  if (!rows.length) return 0;
  const receipts = await ask(rows.map((r) => r.ticket));
  for (const r of rows) {
    const x = receipts[r.ticket];
    if (x?.status === "error" && x.details?.error === "DeviceNotRegistered") await pool.query("delete from devices where id = $1", [r.device_id]);
    else await pool.query("update push_deliveries set ticket = null, status = $3, last_error = $4 where event_id = $1 and device_id = $2", [r.event_id, r.device_id, x?.status === "error" ? "dead" : "sent", x?.message ?? null]);
  }
  return rows.length;
}

// The server calls these addresses, so only the real browser push services are allowed.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];
export function isPushEndpoint(s: string) {
  try { const u = new URL(s); return u.protocol === "https:" && !u.port && !u.username && PUSH_HOSTS.some((h) => h.test(u.hostname)); } catch { return false; }
}
export const testKey = () => randomBytes(9).toString("base64url");
