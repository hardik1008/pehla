import { pool } from "./db";
import { confirmDue } from "./rewards";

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
export function startWorker(log: { error: (o: unknown, m: string) => void; info: (o: unknown, m: string) => void }) {
  let stopped = false, timer: NodeJS.Timeout, running: Promise<void> = Promise.resolve(), n = 0;
  const tick = async () => {
    try {
      let done; do { done = await confirmDue(); if (done) log.info({ done }, "cashback released"); } while (done === 200 && !stopped);
      if (n++ % 10 === 0) {
        await refreshScores();
        await pool.query("delete from sessions where expires_at < now()");
        await pool.query("delete from login_codes where expires_at < now()");
      }
    } catch (e) { log.error(e, "worker tick failed"); }
    if (!stopped) timer = setTimeout(run, 30_000);
  };
  const run = () => { running = tick(); };
  run();
  return async () => { stopped = true; clearTimeout(timer); await running; };
}
