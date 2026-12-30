import type { PoolClient } from "pg";
import { q, type Db } from "./db";
export type Kind = "user_pending" | "user_available" | "points_pending" | "points_available" | "brand_funds" | "platform_pending" | "platform_revenue" | "payout_clearing" | "gift_clearing" | "external";
export type Posting = { kind: Kind; owner?: string | null; amount: number };
const CACHED = new Set<Kind>(["user_pending", "user_available", "points_pending", "points_available", "brand_funds"]);

/** Posts one balanced journal. `ref` makes it exactly-once: a repeat returns false and changes nothing. */
export async function post(c: PoolClient, ref: string, postings: Posting[]): Promise<boolean> {
  const live = postings.filter((p) => p.amount !== 0);
  if (live.reduce((s, p) => s + p.amount, 0) !== 0) throw new Error(`unbalanced journal ${ref}`);
  if (!live.length) return true;
  const [j] = await q(c, "insert into journals (ref) values ($1) on conflict do nothing returning id", [ref]);
  if (!j) return false;
  // A fixed lock order means two concurrent journals can never deadlock.
  live.sort((a, b) => (`${a.kind}${a.owner ?? ""}` < `${b.kind}${b.owner ?? ""}` ? -1 : 1));
  for (const p of live) {
    const id = await accountId(c, p.kind, p.owner ?? null);
    if (CACHED.has(p.kind)) await c.query("update accounts set balance_paise = balance_paise + $2 where id = $1", [id, p.amount]);
    await c.query("insert into entries (journal_id, account_id, amount_paise) values ($1,$2,$3)", [j.id, id, p.amount]);
  }
  return true;
}
async function accountId(c: PoolClient, kind: Kind, owner: string | null): Promise<number> {
  const find = "select id from accounts where kind = $1 and owner_id is not distinct from $2";
  const [a] = await q(c, find, [kind, owner]);
  if (a) return a.id;
  await c.query("insert into accounts (kind, owner_id) values ($1,$2) on conflict do nothing", [kind, owner]);
  return (await q(c, find, [kind, owner]))[0].id;
}
export async function balance(db: Db, kind: Kind, owner: string): Promise<number> {
  return (await q(db, "select balance_paise b from accounts where kind = $1 and owner_id = $2", [kind, owner]))[0]?.b ?? 0;
}
export async function sharedBalance(db: Db, kind: Kind): Promise<number> {
  return (await q(db, "select coalesce(sum(e.amount_paise),0)::bigint b from entries e join accounts a on a.id = e.account_id where a.kind = $1", [kind]))[0].b;
}
