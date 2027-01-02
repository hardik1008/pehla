import { safeFetch } from "./connect/safe-fetch";
import { pool, q } from "./db";
/** Short links hide where they go. This follows a few at a time, so the team and shoppers see the real shop. */
export async function followLinks() {
  const list = await q(pool, "select id, source_url, rev from deals where status = 'review' and link = 'new' order by posted_at desc limit 5");
  await Promise.all(list.map(async (d) => {
    const end = await safeFetch(d.source_url, { maxBytes: 1024 }).then((r) => new URL(r.url), () => null), ok = !!end && end.href.length <= 2000;
    await pool.query("update deals set link = $4, url = coalesce($5, url), host = coalesce($6, host) where id = $1 and rev = $2 and source_url = $3 and status = 'review' and link = 'new'",
      [d.id, d.rev, d.source_url, ok ? "ok" : "unknown", ok ? end.href : null, ok ? end.hostname.replace(/^www\./, "") : null]);
  }));
  return list.length;
}
export async function tidyDeals() {
  await pool.query("update deals set status = 'ended' where status = 'live' and ends_at < now()");
  await pool.query("delete from deals where status in ('rejected','ended') and greatest(posted_at, approved_at, ends_at) < now() - interval '60 days'");
}
