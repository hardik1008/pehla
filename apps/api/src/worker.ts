import { pool } from "./db";
import { announceDrops, releaseExpiredClaims } from "./drops";
import { deliverEmail, deliverInApp, deliverWhatsapp } from "./events";
import { checkReceipts, deliverPush } from "./push";
import { checkHealth } from "./connect/engine";
import { checkPayouts, checkTopups, sendPayouts } from "./money";
import { checkBooks, clear, raise, selfCheck, sendAlerts } from "./ops";
import { askChatBuyers, settleOverdue, watchSellers } from "./missing";
import { confirmDue } from "./rewards";
import { followLinks, readTelegram, tidyDeals } from "./telegram";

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
  await pool.query("delete from devices where seen_at < now() - interval '270 days'");
  await pool.query("delete from alerts where resolved_at < now() - interval '90 days'");
}
/** Repeats a batch job until it has nothing left. */
const drain = (job: () => Promise<number>) => async () => { while (await job()); };
const JOBS: [name: string, everySeconds: number, run: () => Promise<unknown>][] = [
  ["announce drops", 5, announceDrops], ["release drop places", 5, drain(releaseExpiredClaims)],
  ["notifications", 1, drain(deliverInApp)], ["email", 5, drain(() => deliverEmail())],
  ["whatsapp", 5, drain(() => deliverWhatsapp())], ["push", 1, drain(() => deliverPush())], ["push receipts", 300, () => checkReceipts()],
  ["store health", 60, drain(() => checkHealth())], ["missing orders", 60, drain(() => settleOverdue())], ["ask chat buyers", 600, drain(() => askChatBuyers())],
  ["release cashback", 30, drain(confirmDue)], ["send withdrawals", 10, drain(() => sendPayouts())], ["check withdrawals", 300, checkPayouts], ["check top-ups", 60, checkTopups],
  ["alerts", 30, () => sendAlerts()], ["self check", 300, selfCheck], ["watch sellers", 3600, watchSellers], ["check the books", 3600, checkBooks], ["Telegram deals", 20, drain(readTelegram)], ["deal links", 20, drain(followLinks)], ["tidy deals", 600, tidyDeals], ["ranking", 300, refreshScores], ["tidy", 3600, tidy],
];
/** Each job has its own loop, so a slow or failing one never holds up the rest. */
export function startWorker(log: { error: (o: unknown, m: string) => void }) {
  let stopped = false;
  const wake = new Set<() => void>();
  const sleep = (s: number) => new Promise<void>((done) => { const end = () => { clearTimeout(t); wake.delete(end); done(); }; const t = setTimeout(end, s * 1000); wake.add(end); });
  const loops = JOBS.map(async ([name, every, run]) => {
    let bad = 0;
    while (!stopped) {
      try { await run(); if (bad >= 3) await clear(`job:${name}`); bad = 0; }
      catch (e) { log.error(e, `job failed: ${name}`); if (++bad === 3) await raise(`job:${name}`, `A background job keeps failing: ${name}`, String((e as Error).message)); } if (!stopped) await sleep(every); }
  });
  return async () => { stopped = true; for (const w of [...wake]) w(); await Promise.all(loops); };
}
