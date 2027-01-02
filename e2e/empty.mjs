// Every page of the three apps on a database that was only just made: nothing breaks, nothing is made up.
// Needs the apps running on a migrated database without sample data: node e2e/empty.mjs [screenshot dir]
import "./only-here.mjs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const dir = process.argv[2], base = process.env.BASE_URL ?? "http://localhost:3000", admin = process.env.ADMIN_URL ?? "http://localhost:3001", biz = process.env.BUSINESS_URL ?? "http://localhost:3002", problems = [], tag = Date.now().toString(36);
if ((await (await fetch(`${base}/api/v1/offers`)).json()).items.length) { console.error("This database has offers in it. Use one that is empty."); process.exit(1); }
const SAMPLES = /Kavach|Tapri|Nukkad|Night Canteen|Lorem|John Doe|Example order/i, BROKEN = /\bNaN\b|\bundefined\b|\[object|Infinity|Something went wrong|Application error/;
const browser = await chromium.launch();
const open = async (w) => { const c = await browser.newContext({ viewport: { width: w, height: 860 } }), p = await c.newPage(); p.setDefaultTimeout(15000); p.on("pageerror", (e) => problems.push(`${p.url()} ${e.message}`)); p.on("console", (m) => m.type() === "error" && !/40[134]/.test(m.text()) && problems.push(`${p.url()} ${m.text()}`)); return p; };
const code = async (p) => { await p.getByLabel("Code").fill((await p.getByText("Development only").textContent()).match(/\d{6}/)[0]); await p.locator("form .btn").first().click(); };
const signIn = async (p, url, email) => { await p.goto(url); await p.getByRole("button", { name: "Email", exact: true }).click(); await p.getByLabel("Email", { exact: true }).fill(email); await p.getByRole("button", { name: "Email me a code" }).click(); await code(p); };
async function see(p, url, says, name) {
  const r = await p.goto(url); if (r.status() >= 400) problems.push(`${url} answered ${r.status()}`);
  try { await p.locator("main h1, main h2").first().waitFor(); await p.waitForFunction(() => !document.querySelector("main [aria-busy]:not([aria-busy=false])")); if (says) await p.getByText(says).first().waitFor(); } catch { problems.push(`${url} doesn’t say “${says}”`); }
  const text = await p.locator("body").innerText(); for (const bad of [SAMPLES, BROKEN]) { const m = text.match(bad); if (m) problems.push(`${url} shows “${m[0]}”`); }
  if (!/Sample data, no real money/.test(text)) problems.push(`${url} doesn’t say which environment it is`);
  const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (wide > 0) problems.push(`${url} scrolls sideways by ${wide}px`);
  if (dir && name) await p.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
}
const all = async (p, at, list, pre) => { for (const [path, says, shot] of list) await see(p, at + path, says, shot ? `${pre}-${shot}` : undefined); };
async function shopper(w) {
  const p = await open(w), k = `e${w}`;
  await all(p, base, [["/", "The first startups are joining now", "home"], ["/explore", null, "explore"], ["/big-stores", null, "big"], ["/deals", "No deals right now", "deals"], ["/help"], ["/terms"], ["/privacy"], ["/connect-guide"], ["/delete-account"], ["/login"]], k);
  await signIn(p, `${base}/login?next=/wallet`, `shopper-${w}-${tag}@mail.example`); await p.waitForURL("**/wallet");
  await all(p, base, [["/wallet", "You haven’t bought anything yet", "wallet"], ["/orders", null, "orders"], ["/sharing", "You haven’t shared anything yet"], ["/backed", null, "backed"], ["/updates", null, "updates"], ["/profile"], ["/account"]], k);
}
async function founder(w) {
  const p = await open(w), k = `e${w}-b`; await signIn(p, `${biz}/login?next=/`, `founder-${w}-${tag}@mail.example`);
  const on = () => p.getByRole("button", { name: "Continue" }).click(); await p.getByRole("radio", { name: /On my website/ }).check(); await p.getByLabel("Your website’s address").fill(`${base}/demo-store?shop=new-${w}-${tag}`); await on();
  await p.getByLabel("Startup name").fill(`New ${w} ${tag}`); await p.getByLabel("What you sell, in one line").fill("Something we just started"); await p.getByLabel("Category").selectOption({ label: "Food & drink" }); await on(); await p.getByRole("heading", { name: "Make it yours" }).waitFor(); await on(); await p.getByRole("button", { name: "Send for review" }).click(); await p.getByRole("heading", { name: "Get your first sale" }).waitFor();
  await all(p, biz, [["/", "No visits or sales yet", "home"], ["/orders", "No orders yet", "orders"], ["/products", null, "products"], ["/customers", null, "customers"], ["/offers", null, "offers"], ["/offers/new"], ["/money", null, "money"], ["/money/statement", "Nothing moved this month"], ["/places", null, "places"], ["/page"], ["/connect"], ["/team"], ["/more"], ["/help"], ["/sale"]], k);
}
async function team() {
  const p = await open(1440); await p.goto(admin); await p.getByLabel(/work email/i).fill("admin@campus.example"); await p.getByRole("button", { name: "Email me a code" }).click(); await code(p); await p.getByRole("heading", { name: "Needs you" }).waitFor();
  await all(p, admin, [["/", "Nothing right now", "home"], ["/queue", "are waiting for review", "queue"], ["/stores", "No stores yet", "stores"], ["/deals", "No deals are waiting"], ["/orders", "No orders yet"], ["/people"], ["/support", "Nobody is waiting for an answer"], ["/reviews", "No reviews yet"], ["/payouts", null, "payouts"], ["/approvals", "Nothing is waiting for a second person"], ["/gifts"], ["/bank"], ["/growth", "No orders yet", "growth"], ["/campuses", "No campuses yet"], ["/team"], ["/activity", "Nobody on the team has changed anything yet"], ["/system"], ["/stores/startup"], ["/stores/new"]], "e-a");
}
try { await team(); await Promise.all([shopper(1280), shopper(390), founder(1280)]); await founder(390); } catch (e) { problems.push(`stopped: ${e.message.split("\n").slice(0, 3).join(" ")}`); } finally { await browser.close(); }
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
console.log("An empty database looks like one: every page opens, and nothing is made up.");
