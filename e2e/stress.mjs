// Rough treatment for the web apps: awful content, tiny screens, impatient fingers, a failing server. Needs a seeded development server.
import "./only-here.mjs";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = process.env.BASE_URL ?? "http://localhost:3000", admin = process.env.ADMIN_URL ?? "http://localhost:3001", biz = process.env.BUSINESS_URL ?? "http://localhost:3002", problems = [], browser = await chromium.launch(), run = Date.now().toString(36);
const check = (ok, what) => { if (!ok) problems.push(what); };
/** Someone with their own browser. `quiet` allows errors we cause on purpose. */
async function person(email, { at = base, quiet, ...opts } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, ...opts }), page = await ctx.newPage(); page.setDefaultTimeout(9000);
  page.on("dialog", (d) => { problems.push(`a script ran on ${page.url()}`); d.dismiss(); });
  page.on("pageerror", (e) => problems.push(`${page.url()} ${e.message}`));
  if (!quiet) page.on("console", (m) => { if (m.type() === "error") problems.push(`${page.url()} ${m.location().url} ${m.text()}`); });
  const call = async (path, data) => { const r = await ctx.request.fetch(`${at}/api${path}`, { method: data ? "POST" : "GET", data, headers: { origin: at } }); const j = await r.json().catch(() => null); if (!r.ok()) throw new Error(`${path}: ${r.status()} ${JSON.stringify(j)}`); return j; };
  if (email) { const c = await call("/v1/auth/code", { email }); await call("/v1/auth/verify", { challengeId: c.challengeId, code: c.devCode }); }
  return { ctx, page, call };
}
const team = await person("admin@campus.example", { at: admin });
/** A connected, approved, funded startup with the worst text we accept. */
async function startup(name, word) {
  const f = await person(`f${run}${name.length}${word.length}@mail.example`), store = `${base}/demo-store`;
  await f.call("/v1/studio/brand", { name, tagline: word.repeat(80).slice(0, 80), story: word.repeat(1500).slice(0, 1500), category: "food", palette: 2, websiteUrl: store });
  await f.call("/v1/studio/offers", { title: word.repeat(80).slice(0, 80), details: word.repeat(600).slice(0, 600), landingUrl: store, publicBps: 1000, memberBps: 1500, sharerBps: 500, orderCapPaise: 1e9, holdDays: 0, budgetPaise: 1e10 });
  const { brandId } = await f.call("/v1/studio/connect", { method: "api" }), order = (url, amountPaise) => f.call("/dev/order", { clickId: new URL(url).searchParams.get("cashvapas_click"), amountPaise });
  await order((await f.call("/v1/studio/connect/test", {})).url, 500_00);
  const s = await f.call("/v1/studio"); await team.call(`/v1/admin/brands/${brandId}/status`, { status: "approved" }); await team.call(`/v1/admin/offers/${s.offers[0].id}/status`, { status: "live" }); await team.call(`/v1/admin/brands/${brandId}/funds`, { amountPaise: 1e10, reference: `ST${brandId}` });
  return { ...f, slug: s.brand.slug, offerId: s.offers[0].id, order };
}
const [wide, evil] = await Promise.all([startup("W".repeat(40), "W"), startup(`<img src=x onerror=alert(1)>${run}`, "\"'><svg onload=alert(1)>")]);
const me = await person(`s${run}@mail.example`);
const buy = async (who, shop, paise) => shop.order((await who.call("/v1/clicks", { offerId: shop.offerId })).url, paise);
for (const shop of [wide, evil]) { await buy(me, shop, 99_99_999_99); await me.call(`/v1/brands/${shop.slug}/review`, { rating: 5, body: "M".repeat(600) }); await me.call(`/v1/brands/${shop.slug}/save`, { on: true }); await shop.call("/v1/studio/traction", { on: true }); const r = (await shop.call(`/v1/brands/${shop.slug}`)).reviews[0]; await shop.call(`/v1/studio/reviews/${r.id}/reply`, { reply: "W".repeat(500) }); }
{ const v = await me.call("/v1/clicks", { offerId: wide.offerId }); await me.call("/v1/missing", { clickId: new URL(v.url).searchParams.get("cashvapas_click"), orderRef: "W".repeat(100), amountPaise: 1e9 }); }

// ---------- Every page, with that content, from a small old phone to a desk ----------
const tour = (who, at, paths) => Promise.all([320, 390, 768, 1280].map(async (width) => { const page = await who.ctx.newPage(); await page.setViewportSize({ width, height: 800 });
  page.on("dialog", (d) => { problems.push(`a script ran on ${page.url()}`); d.dismiss(); }); page.on("pageerror", (e) => problems.push(`${page.url()} ${e.message}`)); page.on("console", (m) => { if (m.type() === "error") problems.push(`${page.url()} ${m.location().url} ${m.text()}`); });
  for (const p of paths) {
    await page.goto(at + p, { timeout: 30000 }); if (p.includes("#")) await page.reload(); await page.waitForTimeout(1300);
    const over = await page.evaluate(() => { const w = document.documentElement; if (w.scrollWidth <= innerWidth) return null; const el = [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1); return `${w.scrollWidth - innerWidth}px by ${el.slice(0, 2).map((e) => `${e.tagName}.${e.getAttribute("class")}`)}`; });
    check(!over, `${p} at ${width}px runs off the side: ${over}`); check(!(await page.getByText("This didn’t load").count()), `${p} failed to load`);
    if (process.argv[2] && width !== 768) await page.screenshot({ path: `${process.argv[2]}/x${width}${p.replace(/[/#]/g, "_").slice(0, 24)}.png` });
  } await page.close(); }));
const pages = [wide, evil].flatMap((s) => [`/b/${s.slug}`, `/b/${s.slug}/traction`]);
await Promise.all([tour(me, base, ["/", ...pages, "/wallet", "/backed", "/updates", "/account", "/delete-account", "/connect-guide", "/help"]), tour(wide, biz, ["/", "/orders", "/offers", "/offers/drop", "/money", "/connect", "/page", "/more"]), tour(evil, biz, ["/", "/orders", "/page"]),
  tour(team, admin, ["/", "/queue", "/payouts", "/stores", "/people", "/reviews", "/activity"]), tour(await person(null), base, ["/", "/login", pages[0]])]);

// ---------- Impatient fingers ----------
{ const p = await person(`t${run}@mail.example`), slug = "kavach-skin"; let i = 0;
  // Each answer is faster than the one before, so they come back in the wrong order.
  await p.page.route("**/save", async (r) => { const wait = 900 - 300 * Math.min(3, i++); await new Promise((ok) => setTimeout(ok, wait)); await r.continue(); });
  await p.page.goto(`${base}/b/${slug}`); const save = p.page.getByRole("button", { name: /^Save / }).first(); await p.page.waitForTimeout(800);
  for (let n = 0; n < 5; n++) await save.click(); await p.page.waitForTimeout(3500);
  const shown = (await save.getAttribute("aria-pressed")) === "true", kept = (await p.call("/v1/backed")).saved.some((s) => s.brand.slug === slug); check(shown && kept, `five quick taps on Save: the page says ${shown}, the server says ${kept}`);
  let sent = 0; p.page.on("request", (r) => { if (r.method() === "POST" && r.url().endsWith("/v1/clicks")) sent++; });
  await p.page.getByRole("button", { name: /^Shop and get/ }).first().dblclick(); await p.page.getByText("Taking you to").waitFor(); check(sent === 1, `a double tap on Shop made ${sent} visits`);
  await p.page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }))); await p.page.waitForTimeout(200); check(!(await p.page.getByText("Taking you to").isVisible()), "after coming back from a store, the page is still covered"); }

// ---------- A failing server ----------
const down = async () => { const p = await person(`d${run}@mail.example`, { quiet: true }); let fails = 2;
  await p.page.route("**/api/v1/me", (r) => fails-- > 0 ? r.fulfill({ status: 503, json: { code: "busy", message: "Busy" } }) : r.continue());
  await p.page.goto(`${base}/wallet`); await p.page.waitForTimeout(1500); check(!p.page.url().includes("/login"), "a short outage signed someone out"); await p.page.getByText("Ready to withdraw").waitFor({ timeout: 15000 }).catch(() => problems.push("the wallet didn’t come back after a short outage")); };
const lost = async () => { const p = await person(`l${run}@mail.example`, { quiet: true }); await buy(p, wide, 5000_00);
  await p.page.goto(`${base}/wallet`); for (let i = 0; i < 40 && !(await p.call("/v1/wallet")).availablePaise; i++) await p.page.waitForTimeout(1000); await p.page.reload();
  let first = true; await p.page.route("**/v1/payouts", async (r) => { if (!first) return r.continue(); first = false; await r.fetch(); await r.abort(); }); // it arrived, but the answer was lost
  await p.page.getByLabel("Amount in rupees").fill("150"); await p.page.getByLabel("UPI ID").fill("me@bank"); const go = p.page.getByRole("button", { name: "Withdraw" });
  await go.click(); await p.page.getByText("Can't reach Cashvapas").waitFor(); await go.click(); await p.page.getByText("on its way to me@bank").waitFor(); const n = (await p.call("/v1/wallet")).payouts.length; check(n === 1, `a lost answer led to ${n} withdrawals`); };
const hung = async () => { const p = await person(`h${run}@mail.example`, { quiet: true }); await p.page.route("**/v1/clicks", () => {}); await p.page.goto(`${base}/b/kavach-skin`); await p.page.getByRole("button", { name: /^Shop and get/ }).first().click();
  await p.page.getByText("Can't reach Cashvapas").waitFor({ timeout: 28000 }).catch(() => problems.push("a server that never answers leaves the button stuck")); };
await Promise.all([down(), lost(), hung()].map((x) => x.catch((e) => problems.push(e.message.slice(0, 300)))));
await browser.close();
if (problems.length) { console.log([...new Set(problems)].join("\n")); process.exit(1); }
console.log("Web stress test passed.");
