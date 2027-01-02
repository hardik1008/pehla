// The shopper's home, navigation and Explore page. Needs `pnpm dev` and a seeded database.
import "./only-here.mjs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = process.env.BASE_URL ?? "http://localhost:3000", dir = process.argv[2], errors = [], browser = await chromium.launch();
const expect = (ok, what) => { if (!ok) errors.push(what); };
async function open(w = 390, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 820 }, ...opts }), p = await ctx.newPage(); p.setDefaultTimeout(12000);
  p.on("pageerror", (e) => errors.push(`${p.url()} ${e.message}`)); p.on("console", (m) => m.type() === "error" && !/40[01349]/.test(m.text()) && errors.push(`${p.url()} ${m.text()}`)); return p;
}
async function shot(p, n) {
  await p.waitForTimeout(300);
  for (const b of await p.evaluate(() => { const out = [], seen = (e) => e.getClientRects().length > 0, over = document.documentElement.scrollWidth - innerWidth; if (over > 0) out.push(`scrolls sideways by ${over}px`); if (document.querySelectorAll("h1").length !== 1) out.push("needs one main heading");
    for (const e of document.querySelectorAll("a,button,input:not([type=hidden]),select")) if (seen(e) && !(e.getAttribute("aria-label") || e.labels?.length || e.textContent.trim())) out.push(`no name on ${e.outerHTML.slice(0, 80)}`);
    for (const e of document.querySelectorAll(".dock a,.round,select,button.btn")) if (seen(e) && e.getBoundingClientRect().height < 43) out.push(`too small to tap: ${e.textContent || e.ariaLabel}`);
    const top = [...document.querySelectorAll(".top a")].filter(seen).map((e) => e.getBoundingClientRect()); top.forEach((a, i) => top.slice(i + 1).forEach((b) => { if (a.left < b.right - 1 && b.left < a.right - 1) { if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 11) out.push("links at the top overlap"); } })); return out; })) errors.push(`${n}: ${b}`);
  if (dir) await p.screenshot({ path: `${dir}/${n}.png`, fullPage: true });
}
const api = (path) => fetch(`${base}/api${path}`).then((r) => r.json()), names = (p) => p.locator(".card h3 a").allInnerTexts();
let step = "home";
try {
  const { campuses } = await api("/v1/campuses"), full = campuses.find((c) => c.startups > 0), none = campuses.find((c) => !c.startups), { items } = await api("/v1/offers?kind=startup");
  const p = await open(); await p.goto(base); await p.getByRole("heading", { name: "Selling now" }).waitFor();
  const all = await p.locator(".card h3 a").evaluateAll((l) => l.map((a) => a.pathname)); expect(new Set(all).size === all.length, "a startup is shown twice on the home page");
  const boxes = await p.locator(".pile .matchbox").evaluateAll((b) => b.map((x) => x.getAttribute("aria-label"))); expect(boxes.length === 3 && boxes.every((l) => items.some((o) => l === `${o.brand.name}, customer number ${o.brand.customers + 1}`)), `the picture isn’t real: ${boxes}`);
  step = "picking a campus"; await p.getByLabel("Your campus").selectOption(full.slug); await p.getByRole("heading", { name: `Selling now at ${full.name}` }).waitFor(); const near = (await api(`/v1/offers?kind=startup&campus=${full.slug}`)).items.map((o) => o.brand.name), cards = await p.locator("section[aria-labelledby=selling] .card h3 a").allInnerTexts(); expect(cards.length && cards.every((n) => near.includes(n)), "another campus’s startups are mixed in"); await shot(p, "x-campus");
  await p.goto(`${base}/help`); await p.goto(base); await p.getByRole("heading", { name: `Selling now at ${full.name}` }).waitFor();
  if (none) { await p.getByLabel("Your campus").selectOption(none.slug); await p.getByText(`No startups at ${none.name} yet.`).waitFor(); await p.getByRole("heading", { name: "Selling now", exact: true }).waitFor(); await shot(p, "x-campus-none"); }
  await p.getByLabel("Your campus").selectOption(""); await p.getByText("No startups at").waitFor({ state: "detached" });
  step = "a made-up campus"; await p.context().addCookies([{ name: "campus", value: "%3Cscript%3E", url: base }]); await p.goto(base); await p.getByRole("heading", { name: "Selling now", exact: true }).waitFor();
  step = "searching from home"; await p.getByLabel("Search startups").fill("chai"); await p.getByRole("button", { name: "Search" }).click(); await p.waitForURL("**/explore?q=chai"); await p.getByRole("heading", { name: "Results for “chai”" }).waitFor(); expect((await names(p)).includes("Tapri Labs"), "search missed a match"); await shot(p, "x-search");
  step = "filters"; await p.goto(base); await p.locator(".kinds").getByRole("link", { name: "Tech" }).click(); await p.waitForURL("**/explore?category=tech"); await p.getByRole("heading", { name: "Tech", exact: true }).waitFor(); const tech = (await api("/v1/offers?kind=startup&category=tech")).items.map((o) => o.brand.name); expect(JSON.stringify((await names(p)).sort()) === JSON.stringify([...new Set(tech)].sort()), "the category shows the wrong startups");
  await p.getByLabel("Sort by").selectOption("rate"); await p.waitForURL("**category=tech&sort=rate"); await p.getByRole("link", { name: "Everything" }).click(); await p.waitForURL("**/explore?sort=rate"); await p.getByRole("heading", { name: "Startups", exact: true }).waitFor();
  const rates = (await p.locator(".rate strong").allInnerTexts()).map((t) => parseFloat(t)).filter((r) => !isNaN(r)); expect(rates.length > 2 && rates.every((r, i) => !i || r <= rates[i - 1]), `highest cashback isn’t in order: ${rates}`);
  await p.goBack(); await p.waitForURL("**category=tech&sort=rate"); expect((await p.getByLabel("Sort by").inputValue()) === "rate", "going back forgets the sort order");
  await p.getByLabel("Search startups and stores").fill("zzqq"); await p.keyboard.press("Enter"); await p.getByText("Nothing matches “zzqq” yet").waitFor(); expect(/category=tech/.test(p.url()), "searching forgot the category"); await shot(p, "x-nothing"); await p.getByRole("link", { name: "Clear all" }).click(); await p.waitForURL(`${base}/explore`);
  await p.getByLabel("Who sells it").selectOption("partner"); await p.waitForURL("**from=partner"); await p.getByRole("heading", { name: "Big stores", exact: true }).waitFor();
  step = "odd addresses"; for (const u of ["/explore?category=nope&sort=1&from=x&campus=nowhere", `/explore?q=${encodeURIComponent("%_<b>")}`, "/explore?q=a&q=b"]) { const r = await p.goto(base + u); expect(r.status() === 200, `${u} gives ${r.status()}`); }
  await p.goto(`${base}/?q=tee&sort=new`); await p.waitForURL("**/explore?q=tee&sort=new"); await p.goto(`${base}/?category=food`); await p.waitForURL("**/explore?category=food");
  step = "tabs"; for (const [name, url] of [["Home", "/"], ["Explore", "/explore"]]) { await p.locator(".dock").getByRole("link", { name }).click(); await p.waitForURL(base + url); await p.locator(".dock a[aria-current=page]").filter({ hasText: name }).waitFor(); } await p.locator(".dock").getByRole("link", { name: "Profile" }).click(); await p.waitForURL("**/login**");
  await p.getByRole("button", { name: "Email", exact: true }).click(); await p.getByLabel("Email", { exact: true }).fill(`look-${Date.now()}@mail.example`); await p.getByRole("button", { name: "Email me a code" }).click(); await p.getByLabel("Code").fill((await p.getByText("Development only").textContent()).match(/\d{6}/)[0]); await p.locator("form .btn").first().click(); await p.getByRole("heading", { name: "Profile", exact: true }).waitFor();
  await p.getByRole("link", { name: "Backed and saved" }).first().click(); await p.waitForURL("**/backed"); await p.getByRole("link", { name: /^Updates/ }).first().click(); await p.waitForURL("**/updates"); await p.locator(".dock").getByRole("link", { name: "Wallet" }).click(); await p.waitForURL("**/wallet");
  step = "the last thing on a page isn’t under the tabs"; await p.goto(`${base}/terms`); await p.evaluate(() => scrollTo(0, 1e6)); expect(await p.evaluate(() => [...document.querySelectorAll(".foot a")].at(-1).getBoundingClientRect().bottom <= document.querySelector(".dock").getBoundingClientRect().top), "the footer ends under the tabs");
  step = "every width"; const me = await p.context().storageState();
  await Promise.all([320, 390, 768, 1280].map(async (w) => { const q = await open(w, { storageState: me }); for (const [u, n] of [["/", "home"], ["/explore", "explore"], ["/wallet", "wallet"], ["/account", "account"], ["/b/tapri-labs", "brand"]]) { await q.goto(base + u); await q.locator("main h1").first().waitFor(); await shot(q, `y-${n}-${w}`); } const places = await q.locator(".dock").isVisible(), top = await q.locator(".places").isVisible(); expect(places !== top, `at ${w}px the main links show ${places && top ? "twice" : "nowhere"}`); await q.context().close(); }));
  const k = await open(1280, { colorScheme: "dark" }); await k.goto(base); await shot(k, "y-dark-home"); await k.goto(`${base}/explore`); await shot(k, "y-dark-explore");
  const share = await fetch(`${base}/share.png`); expect(share.ok && (await k.locator('meta[property="og:image"]').getAttribute("content")).endsWith("/share.png"), "the link preview has no picture");
} catch (e) { errors.push(`${step}: ${e.message.split("\n").slice(0, 4).join(" ").slice(0, 500)}`); if (dir) await browser.contexts()[0]?.pages()[0]?.screenshot({ path: `${dir}/x-fail.png` }).catch(() => {}); }
await browser.close();
if (errors.length) { console.log([...new Set(errors)].slice(0, 30).join("\n")); process.exit(1); }
console.log("The shop works: home, campus, search, filters, tabs and every width.");
