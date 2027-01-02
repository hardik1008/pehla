import { config } from "./config";
import { pool, q, tx, type Db } from "./db";
import { sendMail } from "./mail";
/** Something the team has to know about. The same problem is one alert, however often it happens. Never throws. */
export async function raise(key: string, title: string, detail = "", db: Db = pool) {
  const run = () => db.query(`insert into alerts (key, title, detail) values ($1,$2,$3) on conflict (key) do update set title = excluded.title, detail = excluded.detail, times = alerts.times + 1, last_at = now(),
    sent_at = case when alerts.resolved_at is null then alerts.sent_at end, first_at = case when alerts.resolved_at is null then alerts.first_at else now() end, resolved_at = null`, [key, title.slice(0, 200), detail.slice(0, 500)]);
  // Inside someone's transaction a failure must stop it. On its own, a failed alert must not break the thing it's about.
  if (db !== pool) return void await run();
  await run().catch((e) => console.error("could not save alert", key, e.message));
}
export const clear = (key: string) => pool.query("update alerts set resolved_at = now() where key = $1 and resolved_at is null", [key]).catch(() => {});

type Send = (to: string, subject: string, text: string) => Promise<unknown>;
/** Tells the team about new problems at once, and about unsolved ones once a day. */
export async function sendAlerts(send: Send = sendMail) {
  const due = await tx((c) => q(c, `update alerts a set sent_at = now() from (select key, sent_at was from alerts where resolved_at is null and (sent_at is null or sent_at < now() - interval '1 day') for update skip locked) d where a.key = d.key returning a.*, d.was`));
  if (!due.length) return 0;
  const text = due.map((a) => `${a.title}${a.times > 1 ? ` (${a.times} times)` : ""}\n${a.detail}`).join("\n\n"), subject = due.length === 1 ? due[0].title : `${due.length} problems on Cashvapas`;
  const sent = await Promise.allSettled([...config.ADMIN_EMAILS.map((to) => send(to, subject, `${text}\n\n${config.ADMIN_ORIGIN}/alerts`)),
    ...(config.ALERT_WEBHOOK ? [fetch(config.ALERT_WEBHOOK, { method: "POST", signal: AbortSignal.timeout(10_000), headers: { "content-type": "application/json" }, body: JSON.stringify({ text: `${text}\n${config.ADMIN_ORIGIN}/alerts` }) }).then((r) => { if (!r.ok) throw new Error(`alert webhook ${r.status}`); })] : [])]);
  // Nobody heard: put them back for the next round.
  if (sent.length && sent.every((s) => s.status === "rejected")) { await pool.query("update alerts set sent_at = null where key = any($1)", [due.map((a) => a.key)]); throw new Error("no alert could be sent"); }
  return due.length;
}
const LATE = [
  ["payouts.waiting", "Withdrawals are waiting for you", "select count(*) n from payouts where status = 'requested' and stage in ('review','stuck') and created_at < now() - interval '1 day'", "People have waited more than a day for a decision."],
  ["payouts.slow", "Withdrawals are taking too long to arrive", "select count(*) n from payouts where status = 'requested' and stage = 'sent' and first_sent_at < now() - interval '4 days'", "The payment company normally finishes within three working days. Ask it about these."],
  ["messages.dead", "Messages aren’t being delivered", "select count(*) n from deliveries d join events e on e.id = d.event_id where d.status = 'dead' and e.created_at > now() - interval '1 day' having count(*) >= 10", "Check the email and WhatsApp settings."],
  ["backup", "Backups have stopped", "select count(*) n from heartbeats where name = 'backup' and at < now() - interval '26 hours'", "The last good backup is more than a day old."],
  ["offsite", "Backups aren’t reaching the other place", "select count(*) n from heartbeats where name = 'offsite' and at < now() - interval '26 hours'", "Look at: docker compose logs offsite"],
  ["restore", "A practice restore is overdue or failing", "select count(*) n from heartbeats where name = 'restore' and at < now() - interval '35 days'", "Look at: docker compose logs backup"],
] as const;
/** Checks the things that go wrong quietly. */
export async function selfCheck() {
  for (const [key, title, sql, detail] of LATE) { const n = (await q(pool, sql))[0]?.n ?? 0; if (n) await raise(key, title, `${n} right now. ${detail}`); else await clear(key); }
}
/** Works every balance out again from the entries. One server at a time, with more time than a web request gets. */
export async function checkBooks() {
  const wrong = await tx(async (c) => {
    if (!(await q(c, "select pg_try_advisory_xact_lock(727275) ok"))[0].ok) return null;
    await c.query("set local statement_timeout = '5min'");
    return q(c, `select a.id from accounts a left join (select account_id, sum(amount_paise) s from entries group by 1) e on e.account_id = a.id
      where a.kind in ('user_pending','user_available','points_pending','points_available','brand_funds') and a.balance_paise <> coalesce(e.s, 0) limit 20`);
  });
  if (wrong?.length) await raise("books", "The books don’t add up", `Accounts ${wrong.map((w) => w.id).join(", ")}. Pause withdrawals until you know why.`); else if (wrong) await clear("books");
}
