import { pool, q } from "./db";
import { HttpError, notFound } from "./errors";
type Db = Parameters<typeof q>[0];
const OWNER_ONLY = (name: string) => new HttpError(403, "owner_only", `Only the owner of ${name} can do that.`);

/** The startup this person owns. Everything a founder can do goes through here, so employees are refused unless a route says otherwise. */
export async function myBrand(userId: string) {
  const [b] = await q(pool, "select * from brands where owner_id = $1", [userId]);
  if (b) return b;
  const [w] = await q(pool, "select b.name from brand_members m join brands b on b.id = m.brand_id where m.user_id = $1", [userId]);
  throw w ? OWNER_ONLY(w.name) : notFound("Set up your startup first.");
}
/** The startup this person sells for, as its owner or an employee. Only for recording and looking up sales. */
export async function mySales(userId: string): Promise<{ id: string; name: string; owner: boolean }> {
  const [b] = await q(pool, "select id, name, owner_id is not distinct from $1 as owner from brands where owner_id = $1 or id = (select brand_id from brand_members where user_id = $1) limit 1", [userId]);
  if (!b) throw notFound("Set up your startup first.");
  return b as any;
}
/** Owners and employees can't earn cashback from, share, or review the startup they sell for. `b` and `u` are SQL for its id and theirs. */
export const WORKS_FOR = (b: string, u: string) => `exists (select 1 from brand_members wf where wf.brand_id = ${b} and wf.user_id = ${u})`;

export type Did = "sale.added" | "sale.returned" | "member.invited" | "member.joined" | "member.declined" | "member.removed" | "member.left"
  | "sale.started" | "sale.handed" | "offer.added" | "offer.changed" | "offer.live" | "offer.paused" | "offer.archived" | "place.added" | "place.changed" | "place.code" | "page.details" | "page.contact" | "page.published" | "page.hidden" | "page.archived" | "page.sent" | "store.connected" | "money.takeout" | "items.changed";
export const did = async (db: Db, brandId: string, actor: string, action: Did, target: string, data: object = {}) => { await q(db, "insert into brand_activity (brand_id, actor_id, action, target, data) values ($1,$2,$3,$4,$5)", [brandId, actor, action, target, data]); };
