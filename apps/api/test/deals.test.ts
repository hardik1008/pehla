import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { FastifyInstance } from "fastify";
const TOKEN = vi.hoisted(() => { const t = `4242:${"A".repeat(35)}`; Object.assign(process.env, { TELEGRAM_BOT_TOKEN: t, TELEGRAM_URL: "http://127.0.0.1:4979" }); return t; });
import { buildApp } from "../src/app";
import { pool, q } from "../src/db";
import { parsePost } from "../src/deal-parser";
import { migrate } from "../src/migrate";
import { followLinks, readTelegram, tidyDeals } from "../src/telegram";

/** Stands in for Telegram: hands out updates from `offset`, and forgets the ones before it. */
const tg = { queue: [] as any[], mode: "ok" as "ok" | "revoked" | "conflict" | "down", offsets: [] as (number | undefined)[], next: 100, slow: false };
const server = createServer(async (req, res) => {
  let body = ""; for await (const c of req) body += c;
  const send = (code: number, o: object) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
  if (tg.mode === "down") return void res.destroy();
  if (tg.mode === "revoked" || !req.url!.startsWith(`/bot${TOKEN}/`)) return send(401, { ok: false, error_code: 401, description: "Unauthorized" });
  if (tg.mode === "conflict") return send(409, { ok: false, error_code: 409, description: "Conflict" });
  if (req.url!.endsWith("/getMe")) return send(200, { ok: true, result: { id: 4242, username: "cashvapas_deals_bot" } });
  const { offset } = JSON.parse(body); tg.offsets.push(offset);
  if (offset) tg.queue = tg.queue.filter((u) => u.update_id >= offset);
  send(200, { ok: true, result: tg.queue.slice(0, 100) });
});
const shop = createServer((req, res) => { if (req.url === "/short") { res.writeHead(302, { location: "/product?tag=x" }); return res.end(); } res.end("x".repeat(5000)); });
let app: FastifyInstance, admin: Me, me: Me, n = 0, msg = 0, shopUrl = "";
type Me = Awaited<ReturnType<typeof login>>;
async function login(email: string) {
  const ask = (url: string, payload: object) => app.inject({ method: "POST", url, payload, headers: { "x-client": "mobile" } });
  const c = (await ask("/v1/auth/code", { email })).json(), r = (await ask("/v1/auth/verify", { challengeId: c.challengeId, code: c.devCode })).json();
  return { call: (method: any, url: string, payload?: any) => app.inject({ method, url, payload, headers: { authorization: `Bearer ${r.token}` } }) };
}
beforeAll(async () => {
  if (!/test/.test(process.env.DATABASE_URL!)) throw new Error("refusing to wipe a database without 'test' in its name");
  await new Promise<void>((ok) => server.listen(4979, "127.0.0.1", ok)); await new Promise<void>((ok) => shop.listen(0, "127.0.0.1", ok));
  shopUrl = `http://127.0.0.1:${(shop.address() as AddressInfo).port}`;
  await pool.query("drop schema public cascade; create schema public"); await migrate();
  app = await buildApp(); admin = await login("admin@campus.example"); me = await login("someone@mail.example");
});
afterAll(async () => { await app.close(); await pool.end(); server.close(); shop.close(); });
beforeEach(() => { tg.mode = "ok"; });
const now = () => Math.floor(Date.now() / 1000), push = (u: object) => tg.queue.push({ update_id: tg.next++, ...u });
const chat = (id: number, more = {}) => ({ id, type: "channel", title: `Loot ${id}`, username: `loot${-id}`, ...more });
const post = (id: number, text: string, more = {}) => ({ message_id: ++msg, date: now(), chat: chat(id), text, ...more });
const read = async () => { while (await readTelegram()); };
const desk = async () => (await admin.call("GET", "/v1/admin/deals")).json(), inShop = async () => (await app.inject("/v1/deals")).json().deals;
/** A channel that is already turned on. */
async function open() {
  const id = -1001000000000 - ++n; push({ my_chat_member: { chat: chat(id), new_chat_member: { status: "administrator" } } }); await read();
  const c = (await desk()).channels.find((x: any) => x.title === `Loot ${id}`); await admin.call("POST", `/v1/admin/deal-channels/${c.id}`, { on: true }); return { id, channel: c.id as string };
}
const publish = (d: any, more = {}) => admin.call("POST", `/v1/admin/deals/${d.id}/publish`, { rev: d.rev, title: d.title, url: d.url, pricePaise: d.pricePaise, wasPaise: d.wasPaise, code: d.code, days: 3, ...more });

test("reads the usual kinds of post", () => {
  expect(parsePost({ text: "🔥🔥 LOOT DEAL 🔥\nboAt Airdopes 141 Earbuds 🎧\nMRP ₹4,490\nDeal price: ₹999\nUse code SAVE10 for ₹100 off\n👉 https://amzn.to/3xYz." })).toMatchObject({ title: "boAt Airdopes 141 Earbuds", pricePaise: 99900, wasPaise: 449000, code: "SAVE10", url: "https://amzn.to/3xYz", host: "amzn.to" });
  expect(parsePost({ text: "Prestige kettle @ Rs. 649.50 (was Rs 1299)\nwww.flipkart.com/p/abc?x=1" })).toMatchObject({ title: expect.stringMatching(/^Prestige kettle/), pricePaise: 64950, wasPaise: 129900, url: "https://www.flipkart.com/p/abc?x=1", host: "flipkart.com" });
  expect(parsePost({ text: "Flat ₹200 off on orders above ₹999\nhttps://shop.example/sale" })).toMatchObject({ pricePaise: null, wasPaise: null });
  expect(parsePost({ text: "Tee 499/- only https://a.example/t" })!.pricePaise).toBe(49900);
  const t = "Mug ₹500 ₹299 Buy now";
  expect(parsePost({ text: t, entities: [{ type: "strikethrough", offset: 4, length: 4 }, { type: "text_link", offset: t.indexOf("Buy"), length: 7, url: "https://mugs.example/1" }] })).toMatchObject({ pricePaise: 29900, wasPaise: 50000, url: "https://mugs.example/1" });
  expect(parsePost({ text: "नया चाय सेट ₹199", buttons: ["https://chai.example/set"] })).toMatchObject({ title: expect.stringContaining("नया चाय सेट"), pricePaise: 19900 });
});
test("chatter and dangerous links are not deals", () => {
  for (const text of ["Good morning everyone!", "Join us https://t.me/joinchat/abc", "x javascript:alert(1)", "https://user:pw@evil.example/x", "https://localhost/x", "https://10.0.0.1/x", "https://shop.example:8443/x", ""]) expect(parsePost({ text }), text).toBeNull();
  expect(parsePost({ text: "x", entities: [{ type: "text_link", offset: 0, length: 1, url: "javascript:alert(1)" }] })).toBeNull();
  const odd = parsePost({ text: `Tee \u202egnp.exe\u0000 \ud800 ₹${"9".repeat(40)} https://a.example/${"b".repeat(100)}` })!; expect(odd.title + odd.body).not.toMatch(/[\u0000\u202e]/);
  const start = Date.now(); parsePost({ text: "deal ".repeat(1000) }); parsePost({ text: "dealoffer".repeat(600) + " https://a.example" }); expect(Date.now() - start).toBeLessThan(500);
});
test("a channel waits for the team, and nothing is public until someone approves it", async () => {
  const id = -1001000000000 - ++n;
  push({ my_chat_member: { chat: chat(id), new_chat_member: { status: "administrator" } } }); push({ channel_post: post(id, "Too early ₹10 https://a.example/early") }); await read();
  let d = await desk(); const c = d.channels.find((x: any) => x.title === `Loot ${id}`); expect(c.status).toBe("waiting"); expect(d.bot).toEqual({ on: true, username: "cashvapas_deals_bot" }); expect(d.deals).toHaveLength(0);
  expect((await admin.call("GET", "/v1/admin/queue")).json().deals).toBeGreaterThan(0);
  await admin.call("POST", `/v1/admin/deal-channels/${c.id}`, { on: true }); push({ channel_post: post(id, "Steel bottle\n₹299 MRP ₹999\nhttps://a.example/bottle") }); await read();
  d = await desk(); const x = d.deals.find((y: any) => y.title === "Steel bottle"); expect(x).toMatchObject({ pricePaise: 29900, wasPaise: 99900, status: "review", host: "a.example", postUrl: `https://t.me/loot${-id}/${msg}` });
  expect(await inShop()).toHaveLength(0); expect((await publish(x, { title: "Steel bottle, 1 litre" })).statusCode).toBe(200);
  const [s] = await inShop(); expect(s).toMatchObject({ title: "Steel bottle, 1 litre", channel: `Loot ${id}`, store: null }); expect(s).not.toHaveProperty("body");
  expect((await q(pool, "select count(*) n from audit_log where action in ('channel.on','deal.live')"))[0].n).toBe(2);
  expect((await admin.call("GET", "/v1/admin/activity")).json().entries[0]).toMatchObject({ action: "deal.live", what: "Steel bottle, 1 litre" });
});
test("only the team can see or change any of it", async () => {
  const { id } = await open(); push({ channel_post: post(id, "Secret ₹5 https://a.example/s") }); await read(); const x = (await desk()).deals.find((y: any) => y.title.startsWith("Secret"));
  for (const [m, u, b] of [["GET", "/v1/admin/deals"], ["POST", "/v1/admin/deals", { text: "Tee https://a.example/x" }], ["POST", `/v1/admin/deals/${x.id}/publish`, { rev: 1, title: "Tee", url: "https://a.example", pricePaise: null, wasPaise: null, code: null, days: 1 }], ["POST", `/v1/admin/deals/${x.id}/remove`, {}], ["POST", `/v1/admin/deal-channels/${x.id}`, { on: true }]] as const) {
    expect((await me.call(m, u, b)).statusCode, u).toBe(403); expect((await app.inject({ method: m, url: u, payload: b as any })).statusCode, u).toBe(401);
  }
});
test("the same posts read twice, or by two servers at once, are one deal", async () => {
  const { id } = await open(); for (let i = 0; i < 12; i++) push({ channel_post: post(id, `Item ${"abcdefghijkl"[i]}aaa ₹${i + 1} https://a.example/${i}`) });
  const again = [...tg.queue]; await Promise.all([readTelegram(), readTelegram(), readTelegram()]); await pool.query("delete from settings where key like 'telegram:%'"); tg.queue = again; await read();
  expect((await q(pool, "select count(*) n from deals d join deal_channels c on c.id = d.channel_id where c.chat_id = $1", [id]))[0].n).toBe(12);
});
test("an edit takes a published deal back to the team, and a view count changes nothing", async () => {
  const { id } = await open(), p = post(id, "Fan heater ₹799 https://a.example/fan"); push({ channel_post: p }); await read();
  const get = async () => (await q(pool, "select * from deals where message_id = $1", [p.message_id]))[0]; let d = await get(); const seen = (await desk()).deals.find((y: any) => y.id === d.id);
  push({ edited_channel_post: { ...p, edit_date: now() + 1, text: "Fan heater ₹899 https://a.example/fan" } }); await read();
  expect((await publish(seen)).json().code).toBe("changed"); d = await get(); expect(d).toMatchObject({ price_paise: 89900, rev: 2 }); expect((await publish({ ...seen, rev: 2, pricePaise: 89900 })).statusCode).toBe(200);
  push({ edited_channel_post: { ...p, edit_date: now() + 2, text: "Fan heater ₹899 https://a.example/fan" } }); await read(); expect((await get()).status).toBe("live");
  push({ edited_channel_post: { ...p, edit_date: now() + 3, text: "Fan heater ₹1 https://evil.example/fan" } }); await read(); expect((await get()).status).toBe("review"); expect((await inShop()).some((x: any) => x.id === d.id)).toBe(false);
  push({ edited_channel_post: { ...p, edit_date: now() + 2, text: "Old news ₹2 https://a.example/old" } }); await read(); expect((await get()).host).toBe("evil.example");
  push({ edited_channel_post: { ...p, edit_date: now() + 4, text: "EXPIRED" } }); await read(); expect((await get()).status).toBe("ended");
  push({ edited_channel_post: { ...p, edit_date: now() + 5, text: "Back ₹3 https://a.example/back" } }); await read(); expect((await get()).status).toBe("ended");
});
test("losing a channel takes its deals down and asks again if it comes back", async () => {
  const { id, channel } = await open(); push({ channel_post: post(id, "Lamp shade ₹150 https://a.example/lamp") }); await read(); const d = (await desk()).deals.find((y: any) => y.title.startsWith("Lamp shade")); await publish(d); expect((await inShop()).some((x: any) => x.id === d.id)).toBe(true);
  push({ my_chat_member: { chat: chat(id), new_chat_member: { status: "left" } } }); await read(); expect((await inShop()).some((x: any) => x.id === d.id)).toBe(false);
  expect((await admin.call("POST", `/v1/admin/deal-channels/${channel}`, { on: true })).statusCode).toBe(409);
  push({ my_chat_member: { chat: chat(id), new_chat_member: { status: "administrator" } } }); await read(); expect((await desk()).channels.find((c: any) => c.id === channel).status).toBe("waiting");
});
test("groups, broken messages and floods of made-up channels are ignored", async () => {
  push({ channel_post: { ...post(-5, "Tee ₹5 https://a.example/g"), chat: { id: -5, type: "supergroup", title: "Group" } } }); push({ channel_post: { nonsense: true } }); push({ my_chat_member: 7 }); push({});
  for (let i = 0; i < 60; i++) push({ my_chat_member: { chat: chat(-2000 - i), new_chat_member: { status: "administrator" } } }); await read();
  expect((await q(pool, "select count(*) n from deal_channels where status in ('waiting','gone')"))[0].n).toBe(50); expect((await q(pool, "select 1 from deal_channels where chat_id = -5"))).toHaveLength(0);
  await pool.query("delete from deal_channels where chat_id between -2100 and -2000");
});
test("a revoked token is explained without ever showing it, and reading picks up where it stopped", async () => {
  const { id } = await open(); push({ channel_post: post(id, "Night lamp ₹90 https://a.example/n") });
  for (const [mode, say] of [["revoked", /BotFather/], ["conflict", /another server/], ["down", /didn’t answer/]] as const) { tg.mode = mode; const e = await readTelegram().then(() => null, (x) => x); expect(e?.message).toMatch(say); expect(`${e.message} ${e.stack} ${e.cause}`).not.toContain(TOKEN); }
  tg.mode = "ok"; await read(); expect((await desk()).deals.some((d: any) => d.title.startsWith("Night lamp"))).toBe(true);
  // After a quiet week Telegram may count from a lower number.
  await pool.query("update settings set value = value || $1 where key like 'telegram:%'", [JSON.stringify({ at: new Date(Date.now() - 8 * 864e5).toISOString() })]); tg.queue = []; tg.next = 5; push({ channel_post: post(id, "Quiet week ₹91 https://a.example/q") }); await read();
  expect((await desk()).deals.some((d: any) => d.title.startsWith("Quiet week"))).toBe(true);
});
test("short links are followed, and one that can't be is marked", async () => {
  const [a, b] = await Promise.all([["Short", `${shopUrl}/short`], ["Dead", "https://nothing.invalid/x"]].map(async ([t, u]) => (await q(pool, "insert into deals (body, source_url, title, url, host) values ('x',$2,$1,$2,'short.example') returning id", [t, u]))[0].id));
  while (await followLinks()); const rows = (await desk()).deals; expect(rows.find((d: any) => d.id === a)).toMatchObject({ link: "ok", url: `${shopUrl}/product?tag=x`, host: "127.0.0.1" }); expect(rows.find((d: any) => d.id === b)).toMatchObject({ link: "unknown", host: "short.example" });
});
test("a pasted post works the same, and bad details are refused", async () => {
  expect((await admin.call("POST", "/v1/admin/deals", { text: "No link in here at all" })).statusCode).toBe(400);
  const { id } = (await admin.call("POST", "/v1/admin/deals", { text: "Desk mat ₹349 https://a.example/mat" })).json(), d = (await desk()).deals.find((x: any) => x.id === id);
  for (const bad of [{ url: "http://a.example" }, { url: "javascript:alert(1)" }, { url: "https://u:p@a.example" }, { wasPaise: 100 }, { pricePaise: 1.5 }, { pricePaise: -5 }, { days: 0 }, { days: 400 }, { title: "" }]) expect((await publish(d, bad)).statusCode, JSON.stringify(bad)).toBe(400);
  const all = await Promise.all([publish(d), publish(d), publish(d)]); expect(all.map((r) => r.statusCode).sort()).toEqual([200, 409, 409]);
  await pool.query("update deals set ends_at = now() - interval '1 second' where id = $1", [id]); expect((await inShop()).some((x: any) => x.id === id)).toBe(false); await tidyDeals(); expect((await q(pool, "select status from deals where id = $1", [id]))[0].status).toBe("ended");
});
test("cashback is mentioned only when that same shop gives it here", async () => {
  const made = (await admin.call("POST", "/v1/admin/deals", { text: "Shelf ₹900 https://www.shelves.example/a" })).json(), d = (await desk()).deals.find((x: any) => x.id === made.id); expect(d.store).toBeNull(); await publish(d);
  const [b] = await q(pool, "insert into brands (kind, slug, name, tagline, category, palette, website_url, status, credit_paise) values ('partner','shelves','Shelves','Shelves and more','home',1,'https://shelves.example/in','approved',100000) returning id");
  const store = async () => (await inShop()).find((x: any) => x.id === made.id).store; expect(await store()).toBeNull();
  await pool.query("insert into offers (brand_id, title, landing_url, public_bps, member_bps, sharer_bps, platform_bps, order_cap_paise, hold_days, budget_paise, status) values ($1,'Back','https://shelves.example',500,500,0,200,100000,7,1000000,'live')", [b.id]); expect(await store()).toBeNull();
  await pool.query("insert into connections (brand_id, method, status, certified_at) values ($1,'network','live',now())", [b.id]); expect(await store()).toEqual({ slug: "shelves", name: "Shelves", reward: "cash", bps: 500, tracked: false });
});
