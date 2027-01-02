import { afterAll, beforeAll, expect, test } from "vitest";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app";
import { pool, q } from "../src/db";
import { parsePost } from "../src/deal-parser";
import { migrate } from "../src/migrate";
import { followLinks, tidyDeals } from "../src/deal-links";

const shop = createServer((req, res) => { if (req.url === "/short") { res.writeHead(302, { location: "/product?tag=x" }); return res.end(); } res.end("x".repeat(5000)); });
let app: FastifyInstance, admin: Me, me: Me, shopUrl = "";
type Me = Awaited<ReturnType<typeof login>>;
async function login(email: string) {
  const ask = (url: string, payload: object) => app.inject({ method: "POST", url, payload, headers: { "x-client": "mobile" } });
  const c = (await ask("/v1/auth/code", { email })).json(), r = (await ask("/v1/auth/verify", { challengeId: c.challengeId, code: c.devCode })).json();
  return { call: (method: any, url: string, payload?: any) => app.inject({ method, url, payload, headers: { authorization: `Bearer ${r.token}` } }) };
}
beforeAll(async () => {
  if (!/test/.test(process.env.DATABASE_URL!)) throw new Error("refusing to wipe a database without 'test' in its name");
  await new Promise<void>((ok) => shop.listen(0, "127.0.0.1", ok));
  shopUrl = `http://127.0.0.1:${(shop.address() as AddressInfo).port}`;
  await pool.query("drop schema public cascade; create schema public"); await migrate();
  app = await buildApp(); admin = await login("admin@campus.example"); me = await login("someone@mail.example");
});
afterAll(async () => { await app.close(); await pool.end(); shop.close(); });
const desk = async () => (await admin.call("GET", "/v1/admin/deals")).json(), inShop = async () => (await app.inject("/v1/deals")).json().deals;
const add = async (text: string) => { const { id } = (await admin.call("POST", "/v1/admin/deals", { text })).json(); return (await desk()).deals.find((x: any) => x.id === id); };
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
test("nothing is public until someone on the team approves it", async () => {
  const x = await add("Steel bottle\n₹299 MRP ₹999\nhttps://a.example/bottle"); expect(x).toMatchObject({ pricePaise: 29900, wasPaise: 99900, status: "review", host: "a.example" });
  expect((await admin.call("GET", "/v1/admin/queue")).json().deals).toBeGreaterThan(0); expect(await inShop()).toHaveLength(0);
  expect((await publish(x, { title: "Steel bottle, 1 litre" })).statusCode).toBe(200);
  const [s] = await inShop(); expect(s).toMatchObject({ title: "Steel bottle, 1 litre", store: null }); expect(s).not.toHaveProperty("body");
  expect((await admin.call("GET", "/v1/admin/activity")).json().entries[0]).toMatchObject({ action: "deal.live", what: "Steel bottle, 1 litre" });
  expect((await admin.call("POST", `/v1/admin/deals/${x.id}/remove`, {})).statusCode).toBe(200); expect(await inShop()).toHaveLength(0);
});
test("only the team can see or change any of it", async () => {
  const x = await add("Secret lamp ₹5 https://a.example/s");
  for (const [m, u, b] of [["GET", "/v1/admin/deals"], ["POST", "/v1/admin/deals", { text: "Tee https://a.example/x" }], ["POST", `/v1/admin/deals/${x.id}/publish`, { rev: 1, title: "Tee", url: "https://a.example", pricePaise: null, wasPaise: null, code: null, days: 1 }], ["POST", `/v1/admin/deals/${x.id}/remove`, {}]] as const) {
    expect((await me.call(m, u, b)).statusCode, u).toBe(403); expect((await app.inject({ method: m, url: u, payload: b as any })).statusCode, u).toBe(401);
  }
});
test("deals an old bot collected stay out of the shop", async () => {
  const [c] = await q(pool, "insert into deal_channels (chat_id, title, status) values (-1, 'Old channel', 'on') returning id");
  await pool.query("insert into deals (channel_id, message_id, body, source_url, title, url, host, status, approved_at, ends_at) values ($1, 1, 'x', 'https://a.example', 'Old find', 'https://a.example', 'a.example', 'live', now(), now() + interval '1 day')", [c.id]);
  expect(JSON.stringify([await inShop(), await desk()])).not.toContain("Old find");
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
