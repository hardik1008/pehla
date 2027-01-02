import type { Environment } from "./config";
import { q, tx, type Db } from "./db";
import { conflict } from "./errors";
import { labelOf, SAMPLE_BRAND, SAMPLE_CAMPUS, SAMPLE_USER } from "./environment";
/** Finds made-up people and startups, says what hangs off each, and can hide them. Nothing here deletes anything or touches the books. */
export type Verdict = "money" | "real people" | "no money";
export type Found = { id: string; name: string; status: string; orders: number; entries: number; heldPaise: number; real: number; verdict: Verdict };
export type TableRow = { table: string; rows: number; sample: number; mixed: number };
export type Report = { environment: Environment | null; at: string; tables: TableRow[]; links: { from: string; to: string; onDelete: string }[]; startups: Found[]; people: Found[]; campuses: { id: string; name: string; people: number; startups: number }[]; unsure: { what: string; id: string; why: string }[]; booksBalance: boolean };
const SB = `(select b.id from brands b where ${SAMPLE_BRAND})`, SU = `(select u.id from users u where ${SAMPLE_USER})`, verdict = (r: any): Verdict => r.real > 0 ? "real people" : r.entries > 0 || r.orders > 0 ? "money" : "no money";
const startups = (db: Db) => q(db, `select b.id, b.name, b.status, (select count(*) from conversions v where v.brand_id = b.id) orders,
    (select count(*) from entries e join accounts a on a.id = e.account_id where a.kind = 'brand_funds' and a.owner_id = b.id) entries, coalesce((select a.balance_paise from accounts a where a.kind = 'brand_funds' and a.owner_id = b.id), 0)::bigint "heldPaise",
    (select count(distinct x.u) from (select user_id u from clicks where brand_id = b.id union select sharer_id from clicks where brand_id = b.id union select user_id from brand_members where brand_id = b.id union select b.owner_id) x where x.u is not null and x.u not in ${SU}) "real"
  from brands b where ${SAMPLE_BRAND} order by b.created_at, b.name`).then((l) => l.map((r) => ({ ...r, verdict: verdict(r) }) as Found));
const people = (db: Db) => q(db, `with n as (select user_id u, count(*) n from conversions group by 1), e as (select a.owner_id u, count(*) n from entries e join accounts a on a.id = e.account_id where a.kind like 'user%' or a.kind like 'points%' group by 1),
    h as (select owner_id u, sum(balance_paise)::bigint n from accounts where kind like 'user%' or kind like 'points%' group by 1), r as (select k.user_id u, count(distinct k.brand_id) n from clicks k where k.brand_id not in ${SB} group by 1)
  select u.id, case when u.staff is not null or u.role = 'admin' then 'team member' else 'person' end as name, case when u.blocked_at is not null then 'blocked' when u.deleted_at is not null then 'deleted' else 'active' end status,
    coalesce(n.n, 0) orders, coalesce(e.n, 0) entries, coalesce(h.n, 0)::bigint "heldPaise", coalesce(r.n, 0) "real" from users u left join n on n.u = u.id left join e on e.u = u.id left join h on h.u = u.id left join r on r.u = u.id where ${SAMPLE_USER} order by u.created_at, u.id`).then((l) => l.map((r) => ({ ...r, verdict: verdict(r) }) as Found));
/** How many rows of each table belong to sample people or startups. "Mixed" joins a sample to something that isn't one, so a person has to look. */
async function tables(db: Db): Promise<TableRow[]> {
  const cols = new Map<string, Set<string>>();
  for (const r of await q(db, "select c.table_name t, c.column_name c from information_schema.columns c join information_schema.tables x using (table_schema, table_name) where c.table_schema = 'public' and x.table_type = 'BASE TABLE' order by 1")) cols.set(r.t, (cols.get(r.t) ?? new Set()).add(r.c));
  const out: TableRow[] = [];
  for (const [t, c] of cols) {
    const brand = c.has("brand_id") ? "t.brand_id" : c.has("offer_id") ? "(select o.brand_id from offers o where o.id = t.offer_id)" : c.has("drop_id") ? "(select o.brand_id from drops d join offers o on o.id = d.offer_id where d.id = t.drop_id)" : null, user = c.has("user_id") ? "t.user_id" : null;
    const own: Record<string, string> = { users: `t.id in ${SU}`, brands: `t.id in ${SB}`, campuses: `t.id in (select c.id from campuses c where ${SAMPLE_CAMPUS})`, campus_domains: `t.campus_id in (select c.id from campuses c where ${SAMPLE_CAMPUS})`, accounts: `t.owner_id in ${SU} or t.owner_id in ${SB}`,
      entries: `t.journal_id in (select e.journal_id from entries e join accounts a on a.id = e.account_id where a.owner_id in ${SU} or a.owner_id in ${SB})`, journals: `t.id in (select e.journal_id from entries e join accounts a on a.id = e.account_id where a.owner_id in ${SU} or a.owner_id in ${SB})` };
    const a = brand && `coalesce(${brand} in ${SB}, false)`, b = user && `coalesce(${user} in ${SU}, false)`, is = own[t] ?? (a && b ? `${a} and (${user} is null or ${b})` : a ?? b ?? "false"), mixed = !own[t] && a && b ? `${user} is not null and ${a} <> ${b}` : "false";
    const [r] = await q(db, `select count(*) rows, count(*) filter (where ${is}) sample, count(*) filter (where ${mixed}) mixed from "${t}" t`);
    out.push({ table: t, ...r });
  }
  return out;
}
/** Reads everything inside one read-only transaction, so it can't change a thing even by mistake. */
export const report = () => tx(async (c): Promise<Report> => {
  await c.query("set transaction isolation level repeatable read, read only"); await c.query("set local statement_timeout = '60s'");
  const s = await startups(c), p = await people(c);
  const campuses = await q(c, `select c.id, c.name, (select count(*) from users u where u.campus_id = c.id and not ${SAMPLE_USER}) people, (select count(*) from brands b where b.campus_id = c.id and not ${SAMPLE_BRAND}) startups from campuses c where ${SAMPLE_CAMPUS} order by c.name`);
  const links = await q(c, `select conrelid::regclass::text "from", confrelid::regclass::text "to", case confdeltype when 'c' then 'deleted with it' when 'n' then 'emptied' else 'blocks deletion' end "onDelete" from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace order by 2, 1`);
  const unsure = [...await q(c, `select 'person' what, u.id, 'Deleted account, so its address is gone. Nobody can tell whether it was a sample.' why from users u where u.deleted_at is not null and not u.sample`),
    ...await q(c, `select 'startup' what, b.id, 'Not a sample, but its name contains test, demo or sample.' why from brands b where not ${SAMPLE_BRAND} and b.name ~* '\\m(test|demo|sample|dummy|fake)\\M'`),
    ...s.filter((x) => x.verdict === "real people").map((x) => ({ what: "startup", id: x.id, why: `Looks like a sample, but ${x.real} real ${x.real === 1 ? "person is" : "people are"} linked to it.` })), ...p.filter((x) => x.verdict === "real people").map((x) => ({ what: "person", id: x.id, why: "Looks like a sample, but used a real startup." }))];
  const [b] = await q(c, `select (select coalesce(sum(amount_paise), 0) from entries) = 0 and not exists (select 1 from accounts a left join (select account_id, sum(amount_paise) s from entries group by 1) e on e.account_id = a.id where a.kind in ('user_pending','user_available','points_pending','points_available','brand_funds') and a.balance_paise <> coalesce(e.s, 0)) ok`);
  return { environment: await labelOf(c) ?? null, at: new Date().toISOString(), tables: await tables(c), links, startups: s, people: p, campuses, unsure, booksBalance: b.ok };
});
/** Takes samples out of sight: startups are suspended and people can't sign in. Their rows and money stay as they are. Anything a real person is linked to is left for someone to decide. */
export const hide = (reason: string, backup: string, by: string) => tx(async (c) => {
  await c.query("select pg_advisory_xact_lock(727277)");
  const s = (await startups(c)).filter((x) => x.verdict !== "real people" && x.status !== "suspended"), p = (await people(c)).filter((x) => x.verdict !== "real people" && x.status === "active" && x.name !== "team member");
  if (!s.length && !p.length) return null;
  const people0 = await q(c, "select id, blocked_at, block_reason from users where id = any($1) order by id for update", [p.map((x) => x.id)]), brands0 = await q(c, "select id, status, status_reason, status_at from brands where id = any($1) order by id for update", [s.map((x) => x.id)]);
  const [b] = await q(c, "insert into sample_batches (reason, backup, before) values ($1, $2, $3) returning id", [reason, backup, JSON.stringify({ people: people0, brands: brands0 })]);
  await c.query("update brands set status = 'suspended', status_reason = $2, status_at = now() where id = any($1)", [s.map((x) => x.id), `Sample data, hidden. ${reason}`.slice(0, 300)]);
  await c.query("update users set blocked_at = now(), block_reason = $2 where id = any($1)", [p.map((x) => x.id), `Sample data, hidden. ${reason}`.slice(0, 200)]);
  await c.query("insert into audit_log (actor_id, action, target, data) values ($1, 'samples.hidden', $2, $3)", [by, String(b.id), { reason, backup, startups: s.length, people: p.length }]);
  return { batch: b.id as number, startups: s.length, people: p.length };
});
/** Puts a batch back. Rows someone has changed since are left alone and counted. */
export const putBack = (batch: number, by: string) => tx(async (c) => {
  await c.query("select pg_advisory_xact_lock(727277)");
  const [b] = await q(c, "select before, undone_at from sample_batches where id = $1 for update", [batch]);
  if (!b) throw conflict("no_batch", "There is no batch with that number."); if (b.undone_at) throw conflict("undone", "That batch has already been put back.");
  let changed = 0;
  for (const x of b.before.people) changed += (await c.query("update users set blocked_at = $2, block_reason = $3 where id = $1 and block_reason like 'Sample data, hidden.%'", [x.id, x.blocked_at, x.block_reason])).rowCount ? 0 : 1;
  for (const x of b.before.brands) changed += (await c.query("update brands set status = $2, status_reason = $3, status_at = $4 where id = $1 and status = 'suspended' and status_reason like 'Sample data, hidden.%'", [x.id, x.status, x.status_reason, x.status_at])).rowCount ? 0 : 1;
  await c.query("update sample_batches set undone_at = now() where id = $1", [batch]);
  await c.query("insert into audit_log (actor_id, action, target, data) values ($1, 'samples.put_back', $2, $3)", [by, String(batch), { leftAlone: changed }]);
  return { startups: b.before.brands.length, people: b.before.people.length, leftAlone: changed };
});
