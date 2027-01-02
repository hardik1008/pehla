import { pool } from "./db";
import { announceDrops, releaseExpiredClaims } from "./drops";
import { deliverEmail, deliverInApp, deliverWhatsapp } from "./events";
import { checkReceipts, deliverPush } from "./push";
import { checkHealth } from "./connect/engine";
import { checkPayouts, checkTopups, sendPayouts } from "./money";
import { config } from "./config";
import { checkBooks, clear, raise, selfCheck, sendAlerts } from "./ops";
import { beat, matchBankDays } from "./safety";
import { askChatBuyers, settleOverdue, watchSellers } from "./missing";
import { expireOrders } from "./place-orders";
import { watchRisk } from "./risk";
import { confirmDue } from "./rewards";
import { followLinks, tidyDeals } from "./deal-links";

/** Ranking: orders count far more than clicks, and new offers get a lift that fades over two weeks. */
export async function refreshScores() {
  await pool.query(`
    update offers o set score = s.score from (
      select o.id, (coalesce(k.n,0) + 20 * coalesce(v.n,0) + greatest(0, 14 - extract(epoch from now() - o.created_at) / 86400) * 5)::int as score
      from offers o
      left join (select offer_id, count(distinct user_id) n from clicks where created_at > now() - interval '7 days' group by 1) k on k.offer_id = o.id
      left join (select offer_id, count(distinct user_id) n from conversions where created_at > now() - interval '7 days' and status <> 'reversed' group by 1) v on v.offer_id = o.id
      where o.status = 'live') s
    where o.id = s.id and o.score <> s.score`);
}
async function tidy() {
  await pool.query("delete from sessions where expires_at < now()");
  await pool.query("delete from auth_challenges where created_at < now() - interval '1 day'");
  // Undelivered events are kept until someone looks at them.
  await pool.query("delete from events e where created_at < now() - interval '90 days' and not exists (select 1 from deliveries d where d.event_id = e.id and d.status <> 'done')");
  await pool.query("delete from inbound where created_at < now() - interval '90 days'");
  await pool.query("delete from early_returns where created_at < now() - interval '60 days'");
  await pool.query("delete from brand_drafts where updated_at < now() - interval '60 days'"); // an application nobody finished
  await pool.query("delete from devices where seen_at < now() - interval '270 days'");
  await pool.query("delete from alerts where resolved_at < now() - interval '90 days'");
  await pool.query("delete from notifications where created_at < now() - interval '13 months'");
  // A visit that led to nothing stops being about a person after 13 months. The startup's count of visits stays the same.
  await pool.query(`update clicks set user_id = null, sharer_id = null where id in (select k.id from clicks k where k.created_at < now() - interval '13 months' and (k.user_id is not null or k.sharer_id is not null)
    and not exists (select 1 from conversions v where v.click_id = k.id) and not exists (select 1 from missing_orders m where m.click_id = k.id) and not exists (select 1 from orders o where o.click_id = k.id) limit 5000)`);
}
/** Our own alerts can't say that we are down, so something outside listens for this. */
const ping = async () => { if (config.HEARTBEAT_URL) await fetch(config.HEARTBEAT_URL, { signal: AbortSignal.timeout(10_000) }); };
/** Repeats a batch job until it has nothing left. */
const drain = (job: () => Promise<number>) => async () => { while (await job()); };
export const JOBS: [name: string, everySeconds: number, run: () => Promise<unknown>][] = [
  ["announce drops", 5, announceDrops], ["release drop places", 5, drain(releaseExpiredClaims)],
  ["notifications", 1, drain(deliverInApp)], ["email", 5, drain(() => deliverEmail())],
  ["whatsapp", 5, drain(() => deliverWhatsapp())], ["push", 1, drain(() => deliverPush())], ["push receipts", 300, () => checkReceipts()],
  ["store health", 60, drain(() => checkHealth())], ["missing orders", 60, drain(() => settleOverdue())], ["ask chat buyers", 600, drain(() => askChatBuyers())],
  ["unconfirmed orders", 30, drain(() => expireOrders())], ["release cashback", 30, drain(confirmDue)], ["send withdrawals", 10, drain(() => sendPayouts())], ["check withdrawals", 300, checkPayouts], ["check top-ups", 60, checkTopups],
  ["alerts", 30, () => sendAlerts()], ["self check", 300, selfCheck], ["watch sellers", 3600, watchSellers], ["look for patterns", 3600, watchRisk], ["check the books", 3600, checkBooks], ["bank match", 1800, matchBankDays], ["tell the watcher", 60, ping], ["deal links", 20, drain(followLinks)], ["tidy deals", 600, tidyDeals], ["ranking", 300, refreshScores], ["tidy", 3600, tidy],
];
/** Each job has its own loop, so a slow or failing one never holds up the rest. */
export function startWorker(log: { error: (o: unknown, m: string) => void }) {
  let stopped = false;
  const wake = new Set<() => void>();
  const sleep = (s: number) => new Promise<void>((done) => { const end = () => { clearTimeout(t); wake.delete(end); done(); }; const t = setTimeout(end, s * 1000); wake.add(end); });
  const loops = JOBS.map(async ([name, every, run]) => {
    let bad = 0, told = 0;
    while (!stopped) {
      try { await run(); if (Date.now() - told > 60_000) { told = Date.now(); await beat(`job:${name}`); } if (bad >= 3) await clear(`job:${name}`); bad = 0; }
      catch (e) { log.error(e, `job failed: ${name}`); if (++bad === 3) await raise(`job:${name}`, `A background job keeps failing: ${name}`, String((e as Error).message)); } if (!stopped) await sleep(every); }
  });
  return async () => { stopped = true; for (const w of [...wake]) w(); await Promise.all(loops); };
}
