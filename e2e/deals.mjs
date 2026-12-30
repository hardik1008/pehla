// A deal from a Telegram channel to the shop, with fake-telegram.mjs playing Telegram.
// Needs `node e2e/fake-telegram.mjs`, `pnpm dev` with the settings it prints, and a seeded database.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = process.env.BASE_URL ?? "http://localhost:3000", admin = process.env.ADMIN_URL ?? "http://localhost:3001", dir = process.argv[2], errors = [], id = -1000000000000 - (Date.now() % 1e9), title = `Campus loot ${-id % 100000}`;
const browser = await chromium.launch(), now = () => Math.floor(Date.now() / 1000);
async function open(w, colorScheme = "light") {
  const p = await (await browser.newContext({ viewport: { width: w, height: 860 }, colorScheme })).newPage(); p.setDefaultTimeout(30_000);
  p.on("pageerror", (e) => errors.push(`${p.url()} ${e.message}`)); p.on("console", (m) => m.type() === "error" && !/401/.test(m.text()) && errors.push(`${p.url()} ${m.text()}`)); return p;
}
const shot = async (p, n) => { const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (wide > 0) errors.push(`${n} scrolls sideways by ${wide}px`); if (dir) { await p.waitForTimeout(350); await p.screenshot({ path: `${dir}/${n}.png`, fullPage: true }); } };
const push = (...u) => fetch("http://127.0.0.1:4980/push", { method: "POST", body: JSON.stringify(u) }), chat = { id, type: "channel", title, username: "campusloot" }, expect = (ok, what) => { if (!ok) throw new Error(what); };
let step = "";
try {
  step = "sign in"; const a = await open(1360); await a.goto(admin); await a.getByLabel(/work email/i).fill("admin@campus.example"); await a.getByRole("button", { name: "Email me a code" }).click();
  await a.getByLabel("Code").fill((await a.getByText("Development only").textContent()).match(/\d{6}/)[0]); await a.locator("form .btn").first().click(); await a.getByRole("link", { name: /^Deals/ }).click();
  step = "a channel appears"; await push({ my_chat_member: { chat, new_chat_member: { status: "administrator" } } }); const row = a.getByRole("listitem").filter({ hasText: title }); await row.getByRole("button", { name: "Turn on" }).waitFor({ timeout: 60_000 }); await shot(a, "t-channel");
  await row.getByRole("button", { name: "Turn on" }).click(); await row.getByText("Reading").waitFor();
  step = "posts arrive"; const good = { message_id: 11, date: now(), chat, text: `🔥 LOOT DEAL 🔥\nMilton steel bottle, 1 litre (${title})\nMRP ₹999\nDeal price ₹349\nUse code CAMPUS20\nhttps://shop.example/bottle?ref=abc` };
  await push({ channel_post: { message_id: 10, date: now(), chat, text: "Good morning everyone!" } }, { channel_post: good }, { channel_post: { message_id: 12, date: now(), chat, text: `<script>alert(1)</script> ${"long".repeat(60)} ₹5\nhttps://shop.example/${"x".repeat(300)}` } });
  const card = a.locator(".dealdesk > li").filter({ hasText: "Milton" }); await card.waitFor({ timeout: 60_000 }); await card.getByText("We couldn’t follow this link").waitFor({ timeout: 60_000 }); await shot(a, "t-review");
  expect((await card.getByLabel("Price now, ₹").inputValue()) === "349" && (await card.getByLabel("Price before, ₹").inputValue()) === "999" && (await card.getByLabel("Coupon code").inputValue()) === "CAMPUS20", "the post was read wrongly");
  expect(!(await fetch(`${base}/api/v1/deals`).then((r) => r.text())).includes(title), "public before the team approved it");
  step = "publish"; await card.getByRole("button", { name: "Publish" }).click(); await card.waitFor({ state: "detached" }); const live = a.locator(".rows > li").filter({ hasText: "Milton" }).filter({ hasText: title }); await live.waitFor();
  step = "long one"; const long = a.locator(".dealdesk > li").filter({ hasText: "alert(1)" }); await long.getByRole("button", { name: "Publish" }).click(); await long.waitFor({ state: "detached" });
  step = "shop"; const s = await open(390), k = await open(1280, "dark"); for (let i = 0; i < 20; i++) { await s.goto(`${base}/deals`); if (await s.getByText(title).count()) break; await s.waitForTimeout(2000); }
  const deal = s.locator(".deal").filter({ hasText: "Milton" }).filter({ hasText: `(${title})` }); expect((await deal.getByRole("link", { name: "See it on shop.example" }).getAttribute("href")) === "https://shop.example/bottle?ref=abc", "wrong link"); await deal.getByText("No cashback on this one").waitFor(); await shot(s, "t-shop-phone"); await k.goto(`${base}/deals`); await shot(k, "t-shop-dark");
  await k.goto(base); await k.getByRole("heading", { name: "Deals from other shops" }).waitFor(); await shot(k, "t-home");
  step = "paste"; await a.getByLabel("The whole message").fill("Notebook set ₹120 https://shop.example/notes"); await a.getByRole("button", { name: "Add to review" }).click(); const note = a.locator(".dealdesk > li").filter({ hasText: "Notebook set" }); await note.getByRole("button", { name: "Reject" }).click(); await note.waitFor({ state: "detached" });
  step = "an edit hides it"; await push({ edited_channel_post: { ...good, edit_date: now() + 5, text: good.text.replace("349", "899") } }); await card.waitFor({ timeout: 60_000 }); expect(!(await fetch(`${base}/api/v1/deals`).then((r) => r.json())).deals.some((d) => d.title.includes("Milton") && d.title.includes(title)), "still public after its price changed");
  step = "channel off"; await a.setViewportSize({ width: 390, height: 860 }); await shot(a, "t-phone"); await row.first().getByRole("button", { name: /Turn off/ }).click(); await row.first().getByText("Off", { exact: true }).waitFor(); expect(!(await fetch(`${base}/api/v1/deals`).then((r) => r.json())).deals.some((d) => d.channel === title), "deals stayed after the channel was turned off");
} catch (e) { errors.push(`${step}: ${e.message.slice(0, 500)}`); if (dir) for (const [i, c] of browser.contexts().entries()) await c.pages()[0]?.screenshot({ path: `${dir}/t-fail-${i}.png`, fullPage: true }); }
await browser.close(); console.log(errors.length ? errors.join("\n") : "Deals test passed: channel, posts, review, shop, edits and turning off."); process.exit(errors.length ? 1 : 0);
