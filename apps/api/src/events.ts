import { inr, pct } from "@pehla/shared";
import type { PoolClient } from "pg";
import { config } from "./config";
import { pool, q, tx } from "./db";
import { sendMail } from "./mail";

type Money = { brand: string; paise: number };
export type EventMap = {
  "cashback.tracked": Money & { sharer: boolean; unlocks: string };
  "cashback.unlocked": Money;
  "cashback.reversed": Money;
  "payout.paid": { paise: number; upi: string };
  "payout.failed": { paise: number; upi: string };
  "brand.first_order": Money;
  "brand.low_funds": Money;
  "drop.soon": { brand: string; slug: string; bps: number; slots: number; startsAt: string };
};
export type EventType = keyof EventMap;
const EMAILED = new Set<EventType>(["cashback.unlocked", "payout.paid", "payout.failed", "brand.first_order", "brand.low_funds", "drop.soon"]);
const time = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", ...o });

const COPY: { [K in EventType]: (d: EventMap[K]) => { title: string; body: string; href: string } } = {
  "cashback.tracked": (d) => ({ title: `${inr(d.paise)} is on its way`, body: `${d.sharer ? `A friend bought from ${d.brand} through your link` : `${d.brand} confirmed your order`}. It unlocks on ${time(d.unlocks, { day: "numeric", month: "long" })}.`, href: "/wallet" }),
  "cashback.unlocked": (d) => ({ title: `${inr(d.paise)} unlocked`, body: `Your cashback from ${d.brand} is ready to withdraw.`, href: "/wallet" }),
  "cashback.reversed": (d) => ({ title: `${inr(d.paise)} was cancelled`, body: `${d.brand} told us the order was returned or cancelled.`, href: "/wallet" }),
  "payout.paid": (d) => ({ title: `${inr(d.paise)} sent to your UPI`, body: `We paid ${d.upi}.`, href: "/wallet" }),
  "payout.failed": (d) => ({ title: "Your withdrawal didn’t go through", body: `${inr(d.paise)} is back in your wallet. Check that ${d.upi} is right and try again.`, href: "/wallet" }),
  "brand.first_order": (d) => ({ title: "Your first order from Pehla", body: `Someone just spent ${inr(d.paise)} at ${d.brand}.`, href: "/studio" }),
  "brand.low_funds": (d) => ({ title: `${d.brand} is running low`, body: `You have ${inr(d.paise)} left. Your offers hide when it runs out.`, href: "/studio" }),
  "drop.soon": (d) => ({ title: `${pct(d.bps)} back at ${d.brand}, from ${time(d.startsAt, { hour: "numeric", minute: "2-digit" })}`, body: `Only the first ${d.slots} buyers get it.`, href: `/b/${d.slug}` }),
};
export const render = (type: EventType, data: any) => (COPY[type] as (d: any) => ReturnType<(typeof COPY)["payout.paid"]>)(data);

/** Call inside the transaction that makes the change. The same key is only ever recorded once. */
export async function emit<K extends EventType>(c: PoolClient, type: K, key: string, userId: string | null, data: EventMap[K]) {
  if (!userId) return;
  await c.query(`with e as (insert into events (dedupe_key, type, user_id, data) values ($1,$2,$3,$4) on conflict do nothing returning id)
    insert into deliveries (event_id, consumer) select id, unnest($5::text[]) from e`, [`${type}:${key}`, type, userId, data, EMAILED.has(type) ? ["inapp", "email"] : ["inapp"]]);
}

const MAX_ATTEMPTS = 8;
/** In-app notifications only touch our database, so claim, write and finish share one transaction: exactly once. */
export async function deliverInApp(limit = 200): Promise<number> {
  return tx(async (c) => {
    const rows = await q(c, `select e.* from deliveries d join events e on e.id = d.event_id where d.consumer = 'inapp' and d.status = 'waiting' and d.next_at <= now() order by d.next_at limit $1 for update of d skip locked`, [limit]);
    for (const e of rows) {
      const n = render(e.type, e.data);
      await c.query("insert into notifications (event_id, user_id, title, body, href, created_at) values ($1,$2,$3,$4,$5,$6) on conflict do nothing", [e.id, e.user_id, n.title, n.body, n.href, e.created_at]);
    }
    await c.query("update deliveries set status = 'done' where consumer = 'inapp' and event_id = any($1::bigint[])", [rows.map((r) => r.id)]);
    return rows.length;
  });
}
/** Email leaves our database, so it is at-least-once: lease the row, send, then mark it. A crash means a retry, never a loss. */
export async function deliverEmail(send = sendMail, limit = 20): Promise<number> {
  const rows = await q(pool, `with due as (select event_id from deliveries where consumer = 'email' and status = 'waiting' and next_at <= now() order by next_at limit $1 for update skip locked)
    update deliveries d set attempts = d.attempts + 1, next_at = now() + interval '5 minutes' from due, events e, users u
    where d.event_id = due.event_id and d.consumer = 'email' and e.id = d.event_id and u.id = e.user_id returning d.event_id, d.attempts, e.type, e.data, u.email`, [limit]);
  await Promise.all(rows.map(async (r) => {
    try {
      const n = render(r.type, r.data);
      await send(r.email, n.title, `${n.body}\n\n${config.WEB_ORIGIN}${n.href}`);
      await pool.query("update deliveries set status = 'done' where event_id = $1 and consumer = 'email'", [r.event_id]);
    } catch (e) {
      const wait = Math.min(2 ** r.attempts * 30, 6 * 3600);
      await pool.query("update deliveries set status = case when attempts >= $3 then 'dead' else 'waiting' end, next_at = now() + make_interval(secs => $4), last_error = $2 where event_id = $1 and consumer = 'email'",
        [r.event_id, String((e as Error).message).slice(0, 300), MAX_ATTEMPTS, wait]);
    }
  }));
  return rows.length;
}
