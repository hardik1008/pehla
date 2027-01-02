import type { FastifyInstance } from "fastify";
import type { AdminTeam, BrandTeam } from "@cashvapas/shared";
import { z } from "zod";
import { accountFor, requireConfirmed, requireStaff, requireStaffConfirmed, requireUser, staffLevel } from "../auth";
import { config } from "../config";
import { pool, q, tx } from "../db";
import { conflict, HttpError, notFound } from "../errors";
import { perPerson } from "../fields";
import { emit } from "../events";
import { did, myBrand } from "../team";
const Id = z.object({ id: z.uuid() });
const email = z.string().trim().toLowerCase().pipe(z.email("Enter their email address.").max(200));
const MAX_PEOPLE = 20, INVITES_A_DAY = 20;

export async function teamRoutes(app: FastifyInstance) {
  // ---------- The Cashvapas team ----------
  app.get("/v1/admin/team", async (req): Promise<AdminTeam> => {
    await requireStaff(req, "team");
    const rows = await q(pool, `select u.id, u.email, u.staff, exists (select 1 from passkeys p where p.user_id = u.id) passkey, (select max(s.seen_at) from sessions s where s.user_id = u.id) "seenAt"
      from users u where u.deleted_at is null and (u.staff is not null or u.email = any($1)) order by u.email`, [config.ADMIN_EMAILS]);
    return { people: rows.map(({ staff, ...r }) => ({ ...r, level: staffLevel({ email: r.email, staff })! })) };
  });
  /** Gives, changes or takes away a role. It counts from their next request, and they have to sign in again. */
  app.post("/v1/admin/team", async (req) => {
    const admin = await requireStaffConfirmed(req, "team"), p = z.object({ email, level: z.enum(["operations", "admin"]).nullable() }).parse(req.body);
    if (config.ADMIN_EMAILS.includes(p.email)) throw conflict("super", "Super admins are set on the server, in ADMIN_EMAILS, so they can’t be changed here.");
    await tx(async (c) => {
      const id = p.level ? await accountFor(c, p.email) : (await q(c, "select id from users where email = $1", [p.email]))[0]?.id;
      const [u] = id ? await q(c, "select staff from users where id = $1 for update", [id]) : [];
      if (!u || (!p.level && !u.staff)) throw notFound("That person isn’t on the team.");
      if (u.staff === p.level) return;
      // Nobody should be able to approve their own startup.
      if (p.level && (await q(c, "select 1 from brands where owner_id = $1 union all select 1 from brand_members where user_id = $1", [id])).length) throw conflict("has_startup", "That person runs or works for a startup here, so they can’t also be on the team.");
      await c.query("update users set staff = $2 where id = $1", [id, p.level]);
      await c.query("delete from sessions where user_id = $1", [id]);
      const [l] = await q(c, "insert into audit_log (actor_id, action, target, data) values ($1,$2,$3,$4) returning id", [admin.id, p.level ? "team.role" : "team.removed", id, p.level ? { level: p.level } : {}]);
      await emit(c, "security.changed", `team:${l!.id}`, id, { what: p.level ? `You’re on the Cashvapas team with the ${p.level} role` : "You’re no longer on the Cashvapas team" });
    });
    return { ok: true };
  });

  // ---------- A startup's own people ----------
  app.get("/v1/studio/team", async (req): Promise<BrandTeam> => {
    const b = await myBrand((await requireUser(req)).id);
    const [people, activity] = await Promise.all([
      q(pool, `select id, email, joined_at "joinedAt" from brand_members where brand_id = $1 order by created_at`, [b.id]),
      q(pool, `select a.id::text, a.action, a.data, a.created_at at, coalesce(u.email, u.phone, 'Deleted account') who, v.external_id "orderRef", v.amount_paise "amountPaise", p.email person
        from brand_activity a join users u on u.id = a.actor_id left join conversions v on v.id = a.target and v.brand_id = a.brand_id left join users p on a.action = 'member.removed' and p.id = a.target
        where a.brand_id = $1 order by a.id desc limit 50`, [b.id])]);
    return { people, activity };
  });
  app.post("/v1/studio/team", perPerson(10), async (req) => {
    const u = (await requireConfirmed(req)).user, b = await myBrand(u.id), p = z.object({ email }).parse(req.body);
    if (p.email === u.email) throw conflict("self", "That’s you. You already run this startup.");
    await tx(async (c) => {
      await c.query("select 1 from brands where id = $1 for no key update", [b.id]);
      const [n] = await q(c, "select (select count(*) from brand_members where brand_id = $1) people, (select count(*) from brand_activity where brand_id = $1 and action = 'member.invited' and created_at > now() - interval '1 day') today", [b.id]);
      if (n.people >= MAX_PEOPLE) throw conflict("full", `A startup can have up to ${MAX_PEOPLE} people. Remove someone first.`);
      if (n.today >= INVITES_A_DAY) throw new HttpError(429, "slow_down", "That’s a lot of invitations for one day. Try again tomorrow.");
      const [m] = await q(c, "insert into brand_members (brand_id, email, invited_by) values ($1,$2,$3) on conflict do nothing returning id", [b.id, p.email, u.id]);
      if (!m) throw conflict("exists", "You’ve already added that person.");
      await did(c, b.id, u.id, "member.invited", m.id);
      // Whether they already have an account is their business, so the answer is the same either way.
      const [them] = await q(c, "select id from users where email = $1 and blocked_at is null", [p.email]);
      if (them) await emit(c, "brand.invited", m.id, them.id, { brand: b.name });
    });
    return { ok: true };
  });
  app.post("/v1/studio/team/:id/remove", async (req) => {
    const u = (await requireConfirmed(req)).user, b = await myBrand(u.id), { id } = Id.parse(req.params);
    await tx(async (c) => {
      const [m] = await q(c, "delete from brand_members where id = $1 and brand_id = $2 returning id, user_id", [id, b.id]);
      if (!m) throw notFound("They’re already gone.");
      await did(c, b.id, u.id, "member.removed", m.user_id ?? m.id);
    });
    return { ok: true };
  });
  app.post("/v1/studio/team/leave", async (req) => {
    const u = await requireUser(req);
    await tx(async (c) => { const [m] = await q(c, "delete from brand_members where user_id = $1 returning brand_id", [u.id]); if (m) await did(c, m.brand_id, u.id, "member.left", u.id); });
    return { ok: true };
  });
  app.post("/v1/studio/invites/:id", async (req) => {
    const u = await requireUser(req), { id } = Id.parse(req.params), { accept } = z.object({ accept: z.boolean() }).parse(req.body);
    await tx(async (c) => {
      // The same lock the team page takes, so nobody can land on both sides at once.
      const [me] = await q(c, "select email, staff from users where id = $1 for update", [u.id]);
      const [m] = me?.email ? await q(c, "select id, brand_id from brand_members where id = $1 and email = $2 and user_id is null for update", [id, me.email]) : [];
      if (!m) throw notFound("That invitation has gone. Ask them to send it again.");
      if (!accept) { await c.query("delete from brand_members where id = $1", [id]); return did(c, m.brand_id, u.id, "member.declined", u.id); }
      if (staffLevel(me as any)) throw conflict("staff", "You’re on the Cashvapas team, so you can’t also work for a startup here.");
      if ((await q(c, "select 1 from brands where owner_id = $1 union all select 1 from brand_members where user_id = $1", [u.id])).length) throw conflict("has_startup", "You already run or work for a startup on Cashvapas.");
      await c.query("update brand_members set user_id = $2, joined_at = now() where id = $1", [id, u.id]);
      await did(c, m.brand_id, u.id, "member.joined", u.id);
    });
    return { ok: true };
  });
}
