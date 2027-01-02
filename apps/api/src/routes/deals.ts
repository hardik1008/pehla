import type { FastifyInstance } from "fastify";
import { isAmazon, type AdminDeals, type Deal, type Visit } from "@cashvapas/shared";
import { z } from "zod";
import { currentUser, fromApp, requireStaff } from "../auth";
import { deepLinks } from "../connect/adapters";
import { pool, q, tx } from "../db";
import { parsePost } from "../deal-parser";
import { bad, conflict, notFound } from "../errors";
import { link, perPerson } from "../fields";
import { createClick, OFFER_IS_OPEN } from "../rewards";
import { botState, setChannel, telegramOn } from "../telegram";
const Id = z.object({ id: z.uuid() });
const money = z.number().int().positive().max(1e10).nullable();
// The same shop here, if there is one. A big store that takes product links counts the deal itself. For others, only its own page counts the visit.
const STORE = `left join lateral (select b.slug, b.name, b.reward, b.in_app, b.kind, o.id offer_id, o.public_bps, z.method, z.settings
  from brands b cross join lateral (select lower(regexp_replace(b.website_url, '^https?://(www\\.)?([^/:?#]+).*$', '\\2')) h) w
    join offers o on o.brand_id = b.id left join accounts a on a.kind = 'brand_funds' and a.owner_id = b.id join connections z on z.brand_id = b.id
  where (w.h = d.host or right(d.host, length(w.h) + 1) = '.' || w.h) and ${OFFER_IS_OPEN} order by (b.kind = 'partner') desc, o.public_bps desc limit 1) s on true`;
const COLS = `d.id, d.title, d.url, d.host, d.price_paise "pricePaise", d.was_paise "wasPaise", d.code, d.posted_at "postedAt", d.ends_at "endsAt", c.title channel,
  case when c.username is not null then 'https://t.me/' || c.username || '/' || d.message_id end "postUrl", case when s.slug is not null then json_build_object('slug', s.slug, 'name', s.name, 'reward', s.reward, 'bps', s.public_bps, 'tracked', s.kind = 'partner' and (s.method = 'tag' or (s.method = 'network' and coalesce(strpos(s.settings->>'template', '{url}'), 0) > 0))) end store`;
/** A price written inside a name. */
const PRICE = /(?:₹|\brs\.?|\binr)\s*\d[\d,.]*(?:\/-)?/i;
// Some stores don't allow their links in an app, so their deals stay on the website.
const SHOWN = `d.status = 'live' and d.ends_at > now() and (coalesce(s.in_app, true) or not $1::boolean)`;

export async function dealRoutes(app: FastifyInstance) {
  app.get("/v1/deals", async (req, reply): Promise<{ deals: Deal[] }> => {
    reply.header("cache-control", "public, max-age=15, stale-while-revalidate=60").header("vary", "x-client");
    const deals = await q<Deal>(pool, `select ${COLS} from deals d left join deal_channels c on c.id = d.channel_id ${STORE} where ${SHOWN} order by d.approved_at desc, d.id limit 60`, [fromApp(req)]);
    return { deals: deals.map((d) => (isAmazon(d.host) ? { ...d, title: d.title.replace(new RegExp(PRICE, "gi"), "").replace(/\s+/g, " ").trim() || "A deal at Amazon", pricePaise: null, wasPaise: null } : d)) };
  });
  /** Opens a deal so that we earn from it, and so does the shopper where the store allows it. */
  app.post("/v1/deals/:id/visit", perPerson(60), async (req): Promise<Visit> => {
    const { id } = Id.parse(req.params), app = fromApp(req);
    const [d] = await q(pool, `select d.url, s.* from deals d ${STORE} where d.id = $2 and ${SHOWN}`, [app, id]);
    if (!d) throw notFound("This deal has ended.");
    if (d.kind !== "partner" || !deepLinks(d.method, d.settings)) return { url: d.url, code: null };
    return createClick(d.offer_id, await currentUser(req), undefined, { landing: d.url, app });
  });
  app.get("/v1/admin/deals", async (req): Promise<AdminDeals> => {
    await requireStaff(req, "deals");
    const [s, channels, deals] = await Promise.all([botState(),
      q(pool, `select c.id, c.title, c.username, c.status, c.last_post_at "lastPostAt", (select count(*) from deals d where d.channel_id = c.id and d.status = 'live' and d.ends_at > now()) live from deal_channels c order by (c.status = 'waiting') desc, c.created_at desc limit 100`),
      q(pool, `select ${COLS}, d.body, d.link, d.status, d.rev, d.edited_at is not null edited from deals d left join deal_channels c on c.id = d.channel_id ${STORE} where d.status = 'review' or (d.status = 'live' and d.ends_at > now()) order by (d.status = 'review') desc, d.posted_at desc limit 200`)]);
    return { bot: { on: telegramOn, username: s.bot ?? null }, channels, deals };
  });
  app.post("/v1/admin/deal-channels/:id", async (req) => {
    const admin = await requireStaff(req, "deals"), { id } = Id.parse(req.params), { on } = z.object({ on: z.boolean() }).parse(req.body);
    const ok = await setChannel(id, on ? "on" : "off", (c) => c.query("insert into audit_log (actor_id, action, target) values ($1,$2,$3)", [admin.id, on ? "channel.on" : "channel.off", id]));
    if (!ok) throw conflict("gone", "The bot is no longer in this channel. Ask its owner to add it again.");
    return { ok: true };
  });
  /** For a channel the bot can't join: someone on the team pastes the post. */
  app.post("/v1/admin/deals", async (req): Promise<{ id: string }> => {
    const admin = await requireStaff(req, "deals"), { text } = z.object({ text: z.string().trim().min(10, "Paste the whole post.").max(4000) }).parse(req.body), d = parsePost({ text });
    if (!d) throw bad("text", "There’s no shop link in that post. Copy the whole message, with its link.");
    return tx(async (c) => {
      const [r] = await q(c, "insert into deals (body, source_url, title, url, host, price_paise, was_paise, code) values ($1,$2,$3,$2,$4,$5,$6,$7) returning id", [d.body, d.url, d.title, d.host, d.pricePaise, d.wasPaise, d.code]);
      await c.query("insert into audit_log (actor_id, action, target) values ($1,'deal.added',$2)", [admin.id, r.id]);
      return { id: r.id };
    });
  });
  app.post("/v1/admin/deals/:id/publish", async (req) => {
    const admin = await requireStaff(req, "deals"), { id } = Id.parse(req.params);
    const b = z.object({ rev: z.number().int().positive().max(1e9), title: z.string().trim().min(3, "Give the deal a name.").max(120), url: z.url({ protocol: /^https$/, error: "Use a link that starts with https://" }).max(2000),
      pricePaise: money, wasPaise: money, code: z.string().trim().max(30).nullable(), days: z.number().int().min(1).max(30) }).parse(req.body);
    if (b.wasPaise && (!b.pricePaise || b.wasPaise <= b.pricePaise)) throw bad("wasPaise", "The old price has to be more than the price now.");
    const u = new URL(b.url);
    if (u.username || u.password) throw bad("url", "That link has a sign-in name in it. Use the plain link.");
    if (isAmazon(u.hostname) && PRICE.test(b.title)) throw bad("title", "Take the price out of the name. Amazon doesn’t allow prices we typed ourselves.");
    await tx(async (c) => {
      const [d] = await q(c, "select d.*, c.status channel from deals d left join deal_channels c on c.id = d.channel_id where d.id = $1 for update of d", [id]);
      if (!d) throw notFound();
      if (d.channel && d.channel !== "on") throw conflict("channel_off", "This deal’s channel is turned off.");
      if (d.status !== "review" || d.rev !== b.rev) throw conflict("changed", "This deal changed while you were looking at it. Check it again.");
      await c.query("update deals set status = 'live', title = $2, url = $3, host = $4, price_paise = $5, was_paise = $6, code = $7, approved_at = now(), ends_at = now() + make_interval(days => $8) where id = $1",
        [id, b.title, u.href, u.hostname.replace(/^www\./, ""), b.pricePaise, b.wasPaise, b.code || null, b.days]);
      await c.query("insert into audit_log (actor_id, action, target) values ($1,'deal.live',$2)", [admin.id, id]);
    });
    return { ok: true };
  });
  app.post("/v1/admin/deals/:id/remove", async (req) => {
    const admin = await requireStaff(req, "deals"), { id } = Id.parse(req.params);
    await tx(async (c) => {
      const [d] = await q(c, "update deals d set status = case d.status when 'review' then 'rejected' else 'ended' end where id = $1 and status in ('review','live') returning status", [id]);
      if (!d) throw notFound("That deal is already gone.");
      await c.query("insert into audit_log (actor_id, action, target) values ($1,$2,$3)", [admin.id, `deal.${d.status}`, id]);
    });
    return { ok: true };
  });
}
