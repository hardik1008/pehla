import type { Drop } from "@cashvapas/shared";
import type { PoolClient } from "pg";
import { pool, q, tx } from "./db";
import { conflict, notFound } from "./errors";
import { brandCard } from "./cards";
import { emit } from "./events";
import { WORKS_FOR } from "./team";
import { capFor, OFFER_IS_OPEN, resolveSharer, visit, type Visit } from "./rewards";

export const HOLD_MINUTES = 30;
const GRACE_MINUTES = 15; // Stores may report an order a little late. The shopper shouldn't lose out.
const MAX_ATTEMPTS = 3;

export async function listDrops(): Promise<Drop[]> {
  const rows = await q(pool, `select d.*, o.public_bps, o.member_bps, ${capFor("d.user_bps")} order_cap_paise, o.title, b.slug, b.name, b.tagline, b.category, b.palette, b.photos, b.customers, b.rating_sum, b.rating_count, b.kind, b.reward
    from drops d join offers o on o.id = d.offer_id join brands b on b.id = o.brand_id left join accounts a on a.kind = 'brand_funds' and a.owner_id = b.id
    where d.status = 'approved' and d.ends_at > now() and d.starts_at < now() + interval '14 days' and ${OFFER_IS_OPEN}
    order by (d.taken >= d.slots), d.starts_at limit 30`);
  return rows.map((r) => ({
    id: r.id, offerId: r.offer_id, title: r.title, bps: r.user_bps, publicBps: r.public_bps, memberBps: r.member_bps, slots: r.slots, left: r.slots - r.taken,
    startsAt: r.starts_at, endsAt: r.ends_at, orderCapPaise: r.order_cap_paise, holdMinutes: HOLD_MINUTES,
    brand: brandCard(r),
  }));
}

/** Takes a place, or returns the shopper's existing one. Lock order everywhere: claim, then drop. */
export async function claimDrop(dropId: string, user: { id: string }, ref?: string): Promise<Visit & { expiresAt: string }> {
  const sharer = await resolveSharer(ref);
  return tx(async (c) => {
    const [d] = await q(c, `select o.*, ${capFor("d.user_bps")} order_cap_paise, d.user_bps, d.slots, d.taken, d.starts_at > now() as early, d.ends_at <= now() as over, b.owner_id, ${WORKS_FOR("b.id", "$2::uuid")} as works_here, ${WORKS_FOR("b.id", "$3::uuid")} as sharer_works_here
      from drops d join offers o on o.id = d.offer_id join brands b on b.id = o.brand_id left join accounts a on a.kind = 'brand_funds' and a.owner_id = b.id
      where d.id = $1 and d.status = 'approved' and ${OFFER_IS_OPEN}`, [dropId, user.id, sharer]);
    if (!d || d.over) throw notFound("This drop has ended.");
    if (d.early) throw conflict("not_started", "This drop hasn’t started yet.");
    if (d.owner_id === user.id || d.works_here) throw conflict("own_brand", "You can’t claim a place in your own drop.");
    // A day-old account can hold one place at a time, so nobody empties the drops with a stack of new ones.
    if ((await q(c, "select 1 from users u where u.id = $1 and u.created_at > now() - interval '1 day' and exists (select 1 from claims k where k.user_id = u.id and k.drop_id <> $2 and k.status = 'held' and k.expires_at > now())", [user.id, dropId])).length) throw conflict("one_at_a_time", "Your account is new, so you can hold one drop place at a time. Use the one you have first.");
    const soldOut = () => conflict("sold_out", "Every place is taken. Places can open up again if someone doesn’t order.");
    const mine = "select *, expires_at > now() as active from claims where drop_id = $1 and user_id = $2 for update";
    let [k] = await q(c, mine, [dropId, user.id]);
    if (!k) {
      if (d.taken >= d.slots) throw soldOut(); // Cheap exit, so a sold-out rush never queues for the counter.
      await c.query("insert into claims (drop_id, user_id) values ($1,$2) on conflict do nothing", [dropId, user.id]);
      [k] = await q(c, mine, [dropId, user.id]);
    }
    if (k.status === "ordered") throw conflict("already_used", "You’ve already used your place in this drop.");
    let expiresAt = k.expires_at;
    const renew = !(k.status === "held" && k.active);
    if (renew) {
      if (k.attempts >= MAX_ATTEMPTS) throw conflict("too_many", "You’ve held a place three times without ordering, so it’s someone else’s turn.");
      [{ expires_at: expiresAt }] = await q(c, "update claims set status = 'held', attempts = attempts + 1, expires_at = now() + make_interval(mins => $2) where id = $1 returning expires_at", [k.id, HOLD_MINUTES]) as any;
    }
    const sharerId = sharer && sharer !== user.id && sharer !== d.owner_id && !d.sharer_works_here ? sharer : null;
    const [member] = await q(c, "select is_member from users where id = $1", [user.id]);
    const [click] = await q(c, `insert into clicks (offer_id, brand_id, user_id, sharer_id, user_bps, base_user_bps, sharer_bps, platform_bps, order_cap_paise, hold_days, claim_id, offer_version, min_order_paise, flat_paise)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`,
      [d.id, d.brand_id, user.id, sharerId, d.user_bps, member.is_member ? d.member_bps : d.public_bps, sharerId ? d.sharer_bps : 0, d.platform_bps, d.order_cap_paise, d.hold_days, k.id, d.version, d.min_order_paise, d.flat_paise]);
    const go = await visit(c, d, click.id);
    // Last step before commit, so the busy counter row is locked for as short a time as possible.
    if (renew && k.status === "released" && !(await takePlace(c, dropId))) throw soldOut();
    return { ...go, expiresAt };
  });
}
const takePlace = async (c: PoolClient, dropId: string) => !!(await c.query("update drops set taken = taken + 1 where id = $1 and taken < slots and ends_at > now() and status = 'approved'", [dropId])).rowCount;

/** Decides whether a reported order gets the drop rate. Call with the order's transaction. */
export async function useClaim(c: PoolClient, claimId: string): Promise<boolean> {
  const [k] = await q(c, "select * from claims where id = $1", [claimId]); // already locked by the caller
  if (k.status === "ordered") return false; // A second order earns the normal rate.
  if (k.status === "released" && !(await takePlace(c, k.drop_id))) return false; // Too late and sold out: normal rate.
  await c.query("update claims set status = 'ordered' where id = $1", [claimId]);
  return true;
}
export async function releaseExpiredClaims(): Promise<number> {
  return tx(async (c) => {
    const rows = await q(c, `select id, drop_id from claims where status = 'held' and expires_at < now() - make_interval(mins => $1) order by id limit 500 for update skip locked`, [GRACE_MINUTES]);
    if (!rows.length) return 0;
    await c.query("select 1 from drops where id = any($1::uuid[]) order by id for update", [rows.map((r) => r.drop_id)]);
    await c.query("update claims set status = 'released' where id = any($1::uuid[])", [rows.map((r) => r.id)]);
    await c.query("update drops d set taken = taken - x.n from (select t.id, count(*) n from unnest($1::uuid[]) t(id) group by 1) x where d.id = x.id", [rows.map((r) => r.drop_id)]);
    return rows.length;
  });
}
/** Ten minutes before a drop, tells everyone who asked. */
export async function announceDrops() {
  return tx(async (c) => {
    const drops = await q(c, `select d.*, b.name, b.slug from drops d join offers o on o.id = d.offer_id join brands b on b.id = o.brand_id
      where d.status = 'approved' and d.announced_at is null and d.starts_at <= now() + interval '10 minutes' and d.ends_at > now() for update of d skip locked`);
    for (const d of drops) {
      for (const r of await q(c, "select user_id from drop_reminders where drop_id = $1", [d.id]))
        await emit(c, "drop.soon", `${d.id}:${r.user_id}`, r.user_id, { brand: d.name, slug: d.slug, bps: d.user_bps, slots: d.slots, startsAt: d.starts_at.toISOString() });
      await c.query("update drops set announced_at = now() where id = $1", [d.id]);
    }
    return drops.length;
  });
}
