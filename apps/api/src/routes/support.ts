import type { FastifyInstance } from "fastify";
import { TICKET_OUTCOMES, TICKET_TOPICS, type AdminTicket, type Ticket } from "@cashvapas/shared";
import { z } from "zod";
import { requireStaff, requireUser } from "../auth";
import { pool, q, tx } from "../db";
import { conflict, notFound } from "../errors";
import { perPerson } from "../fields";
import { looked } from "../safety";
import { emit } from "../events";

const Id = z.object({ id: z.uuid() }), body = z.string().trim().min(5, "Tell us what happened.").max(2000, "Keep it under 2,000 characters."), MAX_OPEN = 5;
const LIST = `select t.id, t.topic, t.status, t.created_at "createdAt", t.updated_at "updatedAt",
    coalesce((select b.name || ', order ' || v.external_id from conversions v join brands b on b.id = v.brand_id where v.id = t.conversion_id), (select b.name || ', order ' || k.code from orders o join brands b on b.id = o.brand_id join clicks k on k.id = o.click_id where o.id = t.order_id), (select 'Withdrawal of ₹' || p.amount_paise / 100 from payouts p where p.id = t.payout_id)) about,
    (select left(m.body, 140) from ticket_messages m where m.ticket_id = t.id and not m.internal order by m.id desc limit 1) last`;
const MESSAGES = `select m.id::text, m.from_team "fromTeam", m.body, m.created_at at from ticket_messages m where m.ticket_id = $1 and not m.internal order by m.id`;
export async function supportRoutes(app: FastifyInstance) {
  app.get("/v1/support", async (req) => ({ tickets: await q<Ticket>(pool, `${LIST} from tickets t where t.user_id = $1 order by t.updated_at desc limit 50`, [(await requireUser(req)).id]) }));
  app.get("/v1/support/:id", async (req): Promise<Ticket> => {
    const u = await requireUser(req), { id } = Id.parse(req.params), [t] = await q<Ticket>(pool, `${LIST} from tickets t where t.id = $1 and t.user_id = $2`, [id, u.id]);
    if (!t) throw notFound("We can’t find that message.");
    return { ...t, messages: await q(pool, MESSAGES, [id]) };
  });
  app.post("/v1/support", perPerson(5), async (req) => {
    const u = await requireUser(req), b = z.object({ topic: z.enum(TICKET_TOPICS.map((t) => t.id) as [string, ...string[]]), body, conversionId: z.uuid().optional(), orderId: z.uuid().optional(), payoutId: z.uuid().optional() }).parse(req.body);
    return tx(async (c) => {
      await c.query("select pg_advisory_xact_lock(hashtextextended($1, 31))", [u.id]);
      if ((await q(c, "select count(*) n from tickets where user_id = $1 and status <> 'closed'", [u.id]))[0].n >= MAX_OPEN) throw conflict("too_many", "You have five open messages. Add to one of those, or close one first.");
      // They can only ask about what's theirs.
      for (const [id, sql] of [[b.conversionId, "select 1 from conversions where id = $1 and (user_id = $2 or sharer_id = $2)"], [b.orderId, "select 1 from orders where id = $1 and user_id = $2"], [b.payoutId, "select 1 from payouts where id = $1 and user_id = $2"]] as const) if (id && !(await q(c, sql, [id, u.id])).length) throw notFound("We can’t find that order.");
      const [t] = await q(c, "insert into tickets (user_id, topic, conversion_id, order_id, payout_id) values ($1,$2,$3,$4,$5) returning id", [u.id, b.topic, b.conversionId ?? null, b.orderId ?? null, b.payoutId ?? null]);
      await c.query("insert into ticket_messages (ticket_id, author_id, from_team, body) values ($1,$2,false,$3)", [t.id, u.id, b.body]);
      return { id: t.id as string };
    });
  });
  app.post("/v1/support/:id/reply", perPerson(10), async (req) => {
    const u = await requireUser(req), { id } = Id.parse(req.params), b = z.object({ body }).parse(req.body);
    await tx(async (c) => {
      if (!(await q(c, "update tickets set status = 'open', outcome = null, resolution = null, closed_by = null, updated_at = now() where id = $1 and user_id = $2 returning id", [id, u.id])).length) throw notFound("We can’t find that message.");
      if ((await q(c, "select count(*) n from ticket_messages where ticket_id = $1", [id]))[0].n >= 200) throw conflict("too_long", "This conversation is very long. Start a new one.");
      await c.query("insert into ticket_messages (ticket_id, author_id, from_team, body) values ($1,$2,false,$3)", [id, u.id, b.body]);
    });
    return { ok: true };
  });
  app.post("/v1/support/:id/close", async (req) => {
    if (!(await pool.query("update tickets set status = 'closed', updated_at = now() where id = $1 and user_id = $2", [Id.parse(req.params).id, (await requireUser(req)).id])).rowCount) throw notFound("We can’t find that message.");
    return { ok: true };
  });
  // ---------- Our team ----------
  const WHO = `, (select w.email from users w where w.id = t.owner_id) owner, t.owner_id is not distinct from $2::uuid mine, t.outcome, t.resolution, coalesce(u.email, u.phone, 'Deleted account') "from", (select b.name from brands b where b.owner_id = u.id) brand, t.user_id "userId", coalesce((select v.click_id from conversions v where v.id = t.conversion_id), (select o.click_id from orders o where o.id = t.order_id)) "orderId" from tickets t join users u on u.id = t.user_id`;
  app.get("/v1/admin/support", async (req): Promise<{ tickets: AdminTicket[] }> => {
    const me = await requireStaff(req, "support");
    const { show } = z.object({ show: z.enum(["open", "answered", "closed"]).default("open") }).parse(req.query);
    return { tickets: await q(pool, `${LIST} ${WHO} where t.status = $1 order by t.updated_at ${show === "open" ? "asc" : "desc"} limit 100`, [show, me.id]) };
  });
  app.get("/v1/admin/support/:id", async (req): Promise<AdminTicket> => {
    const me = await requireStaff(req, "support");
    const { id } = Id.parse(req.params), [t] = await q<AdminTicket>(pool, `${LIST} ${WHO} where t.id = $1`, [id, me.id]);
    if (!t) throw notFound();
    await looked(pool, me.id, "tickets.viewed", [t.userId]);
    return { ...t, messages: await q(pool, MESSAGES, [id]), notes: await q(pool, `select m.id::text, u.email by, m.body, m.created_at at from ticket_messages m left join users u on u.id = m.author_id where m.ticket_id = $1 and m.internal order by m.id`, [id]) };
  });
  app.post("/v1/admin/support/:id", async (req) => {
    const admin = await requireStaff(req, "support"), { id } = Id.parse(req.params), b = z.union([z.object({ body }), z.object({ note: body }), z.object({ close: z.literal(true), outcome: z.enum(Object.keys(TICKET_OUTCOMES) as [string, ...string[]], "Say how it ended."), resolution: z.string().trim().min(5, "Say in a few words how it ended.").max(500) })]).parse(req.body);
    await tx(async (c) => {
      const [t] = await q(c, "select user_id, topic, owner_id from tickets where id = $1 for update", [id]);
      if (!t) throw notFound();
      if ("close" in b) {
        await c.query("update tickets set status = 'closed', outcome = $2, resolution = $3, closed_by = $4, updated_at = now() where id = $1", [id, b.outcome, b.resolution, admin.id]);
        await c.query("insert into audit_log (actor_id, action, target, data) values ($1,'ticket.closed',$2,$3)", [admin.id, id, { outcome: b.outcome, resolution: b.resolution }]); return;
      }
      // Whoever answers first looks after it, until someone else takes it.
      if (!t.owner_id) await c.query("update tickets set owner_id = $2 where id = $1", [id, admin.id]);
      if ("note" in b) { await c.query("insert into ticket_messages (ticket_id, author_id, from_team, internal, body) values ($1,$2,true,true,$3)", [id, admin.id, b.note]); await c.query("insert into audit_log (actor_id, action, target) values ($1,'ticket.note',$2)", [admin.id, id]); return; }
      const [m] = await q(c, "insert into ticket_messages (ticket_id, author_id, from_team, body) values ($1,$2,true,$3) returning id", [id, admin.id, b.body]);
      await c.query("update tickets set status = 'answered', updated_at = now() where id = $1", [id]);
      await c.query("insert into audit_log (actor_id, action, target) values ($1,'ticket.answered',$2)", [admin.id, id]);
      await emit(c, "ticket.reply", String(m.id), t.user_id, { id, selling: t.topic === "selling" || (t.topic === "appeal" && (await q(c, "select 1 from brands where owner_id = $1", [t.user_id])).length > 0) });
    });
    return { ok: true };
  });
  app.post("/v1/admin/support/:id/take", async (req) => {
    const admin = await requireStaff(req, "support"), { id } = Id.parse(req.params), { on } = z.object({ on: z.boolean() }).parse(req.body);
    await tx(async (c) => {
      if (!(await c.query("update tickets set owner_id = case when $2 then $3::uuid end where id = $1", [id, on, admin.id])).rowCount) throw notFound();
      await c.query("insert into audit_log (actor_id, action, target) values ($1,$2,$3)", [admin.id, on ? "ticket.taken" : "ticket.left", id]);
    });
    return { ok: true };
  });
}
