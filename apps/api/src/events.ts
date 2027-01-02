import { inr, pct, points, type PushTopic } from "@cashvapas/shared";
import type { PoolClient } from "pg";
import { config } from "./config";
import { pool, q, tx } from "./db";
import { sendMail } from "./mail";
import { Permanent, sendWhatsappUpdate, TEMPLATES, whatsappReady } from "./whatsapp";

type Money = { brand: string; paise: number; /** Points, not rupees. */ points?: boolean };
const worth = (d: { paise: number; points?: boolean }) => (d.points ? points(d.paise) : inr(d.paise));
export type EventMap = {
  "cashback.tracked": Money & { sharer: boolean; unlocks: string };
  "cashback.unlocked": Money;
  "cashback.reversed": Money;
  "payout.paid": { paise: number; upi: string };
  "payout.failed": { paise: number; upi: string };
  "gift.sent": { shop: string; paise: number };
  "gift.failed": { shop: string; paise: number; why: string };
  "brand.first_order": Money;
  "brand.low_funds": Money;
  "brand.topped_up": Money;
  "cashback.reduced": Money;
  "brand.hidden": { brand: string; why: string };
  "brand.back": { brand: string };
  "brand.added": { brand: string };
  "brand.approved": { brand: string };
  "brand.suspended": { brand: string; why: string };
  "brand.details": { brand: string; ok: boolean; why: string };
  "offer.decided": { brand: string; offer: string; ok: boolean; why?: string };
  "takeout.paid": { brand: string; paise: number; upi: string };
  "takeout.failed": { brand: string; paise: number; why: string };
  "ticket.reply": { id: string; selling: boolean };
  "brand.invited": { brand: string };
  "missing.reported": Money & { order: string };
  "missing.declined": { brand: string; why: string; final: boolean };
  "order.claimed": Money & { code: string; id: string };
  "order.corrected": Money & { code: string; seller: boolean };
  "chat.ask": { brand: string };
  "order.placed": Money & { code: string };
  "order.amount": Money & { said: number; id?: string };
  "order.declined": { brand: string; why: string; id?: string };
  "order.report": Money & { code: string };
  "order.handed": { brand: string; part: boolean; id: string };
  "brand.changes": { brand: string; why: string };
  "brand.rejected": { brand: string; why: string };
  "flag.acted": { why: string };
  "drop.new": { brand: string; slug: string; bps: number; slots: number; startsAt: string };
  "push.test": Record<string, never>;
  "security.login": { device: string };
  "security.changed": { what: string };
  "drop.soon": { brand: string; slug: string; bps: number; slots: number; startsAt: string };
};
export type EventType = keyof EventMap;
const TOPIC: Record<EventType, PushTopic | null> = {
  "cashback.tracked": "cashback", "cashback.unlocked": "cashback", "cashback.reversed": "cashback", "payout.paid": "payouts", "payout.failed": "payouts", "gift.sent": "payouts", "gift.failed": "payouts",
  "brand.first_order": "selling", "brand.low_funds": "selling", "drop.soon": "drops", "drop.new": "drops", "cashback.reduced": "cashback", "brand.hidden": "selling", "brand.back": "selling", "brand.added": "selling", "brand.approved": "selling", "brand.suspended": "selling", "brand.details": "selling", "offer.decided": "selling", "takeout.paid": "selling", "takeout.failed": "selling", "ticket.reply": null, "brand.invited": "selling", "brand.topped_up": "selling", "missing.reported": "selling", "missing.declined": "cashback", "order.claimed": "selling", "order.corrected": "cashback", "chat.ask": "cashback", "order.placed": "selling", "order.report": "selling", "order.amount": "cashback", "order.declined": "cashback", "order.handed": "cashback", "brand.changes": "selling", "brand.rejected": "selling", "flag.acted": null, "push.test": null, "security.login": null, "security.changed": null,
};
export const topicOf = (type: string | null): PushTopic | "other" => (type && TOPIC[type as EventType]) || "other";
// These can't wait for morning: a drop is about to start, or money didn't arrive.
const URGENT = new Set<EventType>(["order.placed", "order.amount", "drop.soon", "payout.failed", "push.test", "security.login", "security.changed", "brand.hidden"]);
/** Quiet hours are 10pm to 8am in India, which has one time zone and no clock changes. */
export function pushTime(type: EventType, now = new Date()): Date {
  const ist = new Date(now.getTime() + 330 * 60_000), h = ist.getUTCHours();
  if (URGENT.has(type) || (h >= 8 && h < 22)) return now;
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + (h >= 22 ? 1 : 0), 8) - 330 * 60_000);
}
const EMAILED = new Set<EventType>(["brand.approved", "brand.changes", "brand.rejected", "flag.acted", "brand.suspended", "brand.details", "offer.decided", "takeout.paid", "takeout.failed", "ticket.reply", "brand.added", "brand.invited", "brand.topped_up", "cashback.unlocked", "payout.paid", "payout.failed", "gift.sent", "gift.failed", "brand.first_order", "brand.low_funds", "drop.soon", "security.login", "security.changed", "brand.hidden", "missing.reported", "missing.declined", "order.claimed", "order.corrected", "order.report", "order.declined"]);
const time = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", ...o });

const COPY: { [K in EventType]: (d: EventMap[K]) => { title: string; body: string; href: string } } = {
  "cashback.tracked": (d) => ({ title: `${worth(d)} ${d.points ? "are" : "is"} on ${d.points ? "their" : "its"} way`, body: `${d.sharer ? `A friend bought from ${d.brand} through your link` : `${d.brand} confirmed your order`}. It unlocks on ${time(d.unlocks, { day: "numeric", month: "long" })}.`, href: "/wallet" }),
  "cashback.unlocked": (d) => ({ title: `${worth(d)} unlocked`, body: d.points ? `Your points from ${d.brand} are ready to swap for a gift card.` : `Your cashback from ${d.brand} is ready to withdraw.`, href: "/wallet" }),
  "cashback.reversed": (d) => ({ title: `${worth(d)} ${d.points ? "were" : "was"} cancelled`, body: `${d.brand} told us the order was returned or cancelled.`, href: "/wallet" }),
  "cashback.reduced": (d) => ({ title: d.points ? `You now get ${points(d.paise)}` : `Your cashback is now ${inr(d.paise)}`, body: `${d.brand} refunded part of your order.`, href: "/wallet" }),
  "brand.hidden": (d) => ({ title: `${d.brand} is hidden from shoppers`, body: `${d.why} We’ll show it again as soon as it works.`, href: "/studio" }),
  "brand.back": (d) => ({ title: `${d.brand} is back`, body: "Your store is connected again and shoppers can see your offers.", href: "/studio" }),
  "brand.added": (d) => ({ title: `${d.brand} is on Cashvapas`, body: "Our team set it up for you. Sign in with this email address, then connect your store so shoppers can find you.", href: "/studio" }),
  "brand.approved": (d) => ({ title: `${d.brand} is approved`, body: "Shoppers can see you once your offer is approved, your orders are connected and you have funds.", href: "/studio" }),
  "brand.suspended": (d) => ({ title: `${d.brand} is suspended`, body: `${d.why} Shoppers can’t see it, and cashback waits until we’ve sorted this out. Write to us from Help.`, href: "/studio" }),
  "brand.details": (d) => d.ok ? { title: `${d.brand}’s new details are live`, body: "Shoppers see them from now on.", href: "/studio" } : { title: "Your new details weren’t approved", body: `${d.why} Shoppers still see the old ones.`, href: "/studio" },
  "offer.decided": (d) => d.ok ? { title: "Your offer is approved", body: `“${d.offer}” at ${d.brand} can now go live.`, href: "/studio" } : { title: "Your offer wasn’t approved", body: `“${d.offer}” at ${d.brand}. ${d.why ? `We said: ${d.why} You can change it and send it again.` : "Write to us from Help if you’d like to know why, or change it and send it again."}`, href: "/studio" },
  "takeout.paid": (d) => ({ title: `${inr(d.paise)} sent back to you`, body: `We paid ${d.upi} from ${d.brand}’s funds.`, href: "/studio" }),
  "takeout.failed": (d) => ({ title: "We couldn’t send your money", body: `${inr(d.paise)} is back in ${d.brand}’s funds. ${d.why}`, href: "/studio" }),
  "ticket.reply": (d) => ({ title: "We’ve answered you", body: "Open your message to read our reply.", href: d.selling ? `/studio/support/${d.id}` : `/support/${d.id}` }),
  "brand.invited": (d) => ({ title: `${d.brand} wants to add you to their team`, body: "You’d enter sales for them. You won’t earn cashback there while you’re on their team. If you don’t know them, decline it.", href: "/studio" }),
  "brand.topped_up": (d) => ({ title: `${inr(d.paise)} added to ${d.brand}`, body: "Your payment arrived and is ready to use.", href: "/studio" }),
  "missing.reported": (d) => ({ title: "A shopper’s order is missing", body: `They say they spent ${inr(d.paise)} at ${d.brand}, order ${d.order}. Answer within 72 hours, or our team will decide.`, href: "/studio" }),
  "missing.declined": (d) => ({ title: `${d.brand} order not approved`, body: d.final ? `Our team checked. ${d.why}` : `They said: ${d.why} If that’s wrong, ask us to look at it.`, href: "/wallet" }),
  "order.claimed": (d) => ({ title: `Did you get an order for ${inr(d.paise)}?`, body: `A customer with code ${d.code} says they paid ${d.brand}. Answer yes or no within 72 hours, or our team will decide.`, href: "/studio" }),
  "order.corrected": (d) => d.seller ? { title: `We corrected order ${d.code}`, body: `A customer asked us to check it, and we agreed with them. It now counts as ${inr(d.paise)} at ${d.brand}. Write to us if that’s wrong.`, href: "/studio" } : { title: "We put your order right", body: `Your cashback from ${d.brand} is now ${inr(d.paise)}.`, href: "/wallet" },
  "chat.ask": (d) => ({ title: `Did you buy from ${d.brand}?`, body: "If you did, tell us what you paid to get your cashback. If not, there’s nothing to do.", href: "/wallet" }),
  "order.placed": (d) => ({ title: `New order for ${inr(d.paise)}`, body: `Code ${d.code} at ${d.brand}. Confirm it once you have the money.`, href: "/studio" }),
  "order.amount": (d) => ({ title: `${d.brand} says it was ${inr(d.paise)}`, body: `You entered ${inr(d.said)}. Agree to their amount to get your cashback, or ask us to check.`, href: d.id ? `/orders/${d.id}` : "/wallet" }),
  "order.declined": (d) => ({ title: `${d.brand} didn’t confirm your order`, body: `They said: ${d.why} If you paid, ask us to check.`, href: d.id ? `/orders/${d.id}` : "/wallet" }),
  "order.report": (d) => ({ title: `Did you get ${inr(d.paise)}?`, body: `A customer with code ${d.code} says they paid ${d.brand}. Answer within 72 hours, or our team will decide.`, href: "/studio" }),
  "order.handed": (d) => ({ title: d.part ? `${d.brand} handed over part of your order` : `${d.brand} says you have your order`, body: "If that’s not right, open the order and ask for help.", href: `/orders/${d.id}` }),
  "brand.changes": (d) => ({ title: `${d.brand} needs a few changes`, body: `${d.why} Change it, then send it to us again.`, href: "/studio" }),
  "brand.rejected": (d) => ({ title: `We can’t list ${d.brand}`, body: `${d.why} If you think that’s wrong, ask us to look again from Help.`, href: "/studio" }),
  "flag.acted": (d) => ({ title: "We looked at your account", body: `${d.why} If you think that’s wrong, ask us to look again from Help.`, href: "/support" }),
  "drop.new": (d) => ({ title: `${d.brand} has a drop coming`, body: `${pct(d.bps)} back for the first ${d.slots} buyers, on ${time(d.startsAt, { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}.`, href: `/b/${d.slug}` }),
  "payout.paid": (d) => ({ title: `${inr(d.paise)} sent to your UPI`, body: `We paid ${d.upi}.`, href: "/wallet" }),
  "gift.sent": (d) => ({ title: `Your ${inr(d.paise)} ${d.shop} gift card is ready`, body: "Open your wallet to see the code.", href: "/wallet" }),
  "gift.failed": (d) => ({ title: `We couldn’t get your ${d.shop} gift card`, body: `${d.why} Your ${points(d.paise)} are back in your wallet.`, href: "/wallet" }),
  "payout.failed": (d) => ({ title: "Your withdrawal didn’t go through", body: `${inr(d.paise)} is back in your wallet. Check that ${d.upi} is right and try again.`, href: "/wallet" }),
  "brand.first_order": (d) => ({ title: "Your first order from Cashvapas", body: `Someone just spent ${inr(d.paise)} at ${d.brand}.`, href: "/studio" }),
  "brand.low_funds": (d) => ({ title: `${d.brand} is running low`, body: `You have ${inr(d.paise)} left. Your offers hide when it runs out.`, href: "/studio" }),
  "security.login": (d) => ({ title: "New sign-in to your account", body: `Someone signed in with ${d.device}. If that wasn’t you, sign them out now.`, href: "/account" }),
  "security.changed": (d) => ({ title: "Your account was changed", body: `${d.what}. If that wasn’t you, sign out other devices and contact us.`, href: "/account" }),
  "push.test": () => ({ title: "Notifications are on", body: "This is what an update from Cashvapas looks like.", href: "/updates" }),
  "drop.soon": (d) => ({ title: `${pct(d.bps)} back at ${d.brand}, from ${time(d.startsAt, { hour: "numeric", minute: "2-digit" })}`, body: `Only the first ${d.slots} buyers get it.`, href: `/b/${d.slug}` }),
};
export const render = (type: EventType, data: any) => (COPY[type] as (d: any) => ReturnType<(typeof COPY)["payout.paid"]>)(data);

/** Call inside the transaction that makes the change. The same key is only ever recorded once. */
export async function emit<K extends EventType>(c: PoolClient, type: K, key: string, userId: string | null, data: EventMap[K]) {
  if (!userId) return;
  await c.query(`with e as (insert into events (dedupe_key, type, user_id, data) values ($1,$2,$3,$4) on conflict do nothing returning id)
    , d as (insert into deliveries (event_id, consumer, next_at)
      select e.id, c, case when c = 'whatsapp' then $6 else now() end from e, unnest($5::text[]) c join users u on u.id = $3
      where (c <> 'email' or u.email is not null)
        and (c <> 'whatsapp' or (u.phone is not null and u.whatsapp_at is not null and not exists (select 1 from push_muted m where m.user_id = $3 and m.topic = $7))))
    insert into push_deliveries (event_id, device_id, next_at) select e.id, v.id, $6 from e join devices v on v.user_id = $3
      where not exists (select 1 from push_muted m where m.user_id = $3 and m.topic = $7)`,
    [`${type}:${key}`, type, userId, data, type === "push.test" ? [] : ["inapp", ...(EMAILED.has(type) ? ["email"] : []), ...(TEMPLATES[type] && !("points" in data && data.points) ? ["whatsapp"] : [])], pushTime(type), TOPIC[type] ?? ""]);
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
type Row = { event_id: number; attempts: number; type: EventType; data: any; email: string | null; phone: string | null; whatsapp_at: Date | null };
/** Email and WhatsApp leave our database, so they are at-least-once: lease the row, send, then mark it. A crash means a retry, never a loss. */
async function deliverOut(consumer: "email" | "whatsapp", send: (r: Row) => Promise<string | void>, limit: number): Promise<number> {
  const rows = await q<Row>(pool, `with due as (select event_id from deliveries where consumer = $2 and status = 'waiting' and next_at <= now() order by next_at limit $1 for update skip locked)
    update deliveries d set attempts = d.attempts + 1, next_at = now() + interval '5 minutes' from due, events e, users u
    where d.event_id = due.event_id and d.consumer = $2 and e.id = d.event_id and u.id = e.user_id returning d.event_id, d.attempts, e.type, e.data, u.email, u.phone, u.whatsapp_at`, [limit, consumer]);
  await Promise.all(rows.map(async (r) => {
    try {
      const late = r.type === "drop.soon" && Date.parse(r.data.startsAt) < Date.now() - 30 * 60_000;
      const id = late ? null : await send(r);
      await pool.query("update deliveries set status = 'done', external_id = $3 where event_id = $1 and consumer = $2", [r.event_id, consumer, id ?? null]);
    } catch (e) {
      const wait = Math.min(2 ** r.attempts * 30, 6 * 3600);
      await pool.query("update deliveries set status = case when $5 or attempts >= $4 then 'dead' else 'waiting' end, next_at = now() + make_interval(secs => $6), last_error = $3 where event_id = $1 and consumer = $2",
        [r.event_id, consumer, String((e as Error).message).slice(0, 300), MAX_ATTEMPTS, e instanceof Permanent, wait]);
    }
  }));
  return rows.length;
}
export const deliverEmail = (send = sendMail, limit = 20) => deliverOut("email", async (r) => { const n = render(r.type, r.data); if (r.email) await send(r.email, n.title, `${n.body}\n\n${config.WEB_ORIGIN}${n.href}`); }, limit);
export const deliverWhatsapp = (send = whatsappReady ? sendWhatsappUpdate : async () => "not-set-up", limit = 20) =>
  // They may have said STOP since this was queued.
  deliverOut("whatsapp", async (r) => { if (r.phone && r.whatsapp_at) return send(r.phone, r.type, r.data); }, limit);
