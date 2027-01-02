// The team adds a startup in the admin app, the founder signs in to find it waiting, connects it, and shoppers see it.
// Needs `pnpm dev` and a seeded database.
import "./only-here.mjs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = process.env.BASE_URL ?? "http://localhost:3000", admin = process.env.ADMIN_URL ?? "http://localhost:3001", biz = process.env.BUSINESS_URL ?? "http://localhost:3002", dir = process.argv[2], errors = [], tag = Date.now().toString(36), name = `Chai Cart ${tag}`, slug = `chai-cart-${tag}`, email = `chai-${tag}@mail.example`;
const browser = await chromium.launch();
async function open(w = 1280) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 860 } }), page = await ctx.newPage(); page.setDefaultTimeout(9000);
  page.on("pageerror", (e) => errors.push(`${page.url()} ${e.message}`)); page.on("console", (m) => m.type() === "error" && !/40[0139]/.test(m.text()) && errors.push(`${page.url()} ${m.text()}`)); return page;
}
const shot = async (p, n) => { const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (wide > 0) errors.push(`${n} scrolls sideways by ${wide}px`); if (dir) { await p.waitForTimeout(350); await p.screenshot({ path: `${dir}/${n}.png`, fullPage: true }); } };
const code = async (p) => { await p.getByLabel("Code").fill((await p.getByText("Development only").textContent()).match(/\d{6}/)[0]); await p.locator("form .btn").first().click(); };
const signIn = async (p, who, next, at = base) => { await p.goto(`${at}/login?next=${next}`); await p.getByRole("button", { name: "Email", exact: true }).click(); await p.getByLabel("Email", { exact: true }).fill(who); await p.getByRole("button", { name: "Email me a code" }).click(); await code(p); await p.waitForURL(`**${next}**`); };
const expect = (ok, what) => { if (!ok) errors.push(what); };
const listed = async () => (await fetch(`${base}/api/v1/offers?q=${encodeURIComponent(name)}`).then((r) => r.json())).items.length === 1;
let step = "team signs in";
try {
  const a = await open(1440); await a.goto(admin); await a.getByLabel(/work email/i).fill("admin@campus.example"); await a.getByRole("button", { name: "Email me a code" }).click(); await code(a);
  step = "team adds a startup"; await a.getByRole("link", { name: "Stores", exact: true }).click(); await shot(a, "s-stores"); await a.getByRole("link", { name: "Add a startup" }).click(); await a.getByRole("heading", { name: "Add a startup" }).waitFor();
  const fill = async (label, v) => a.getByLabel(label, { exact: true }).fill(v), send = async () => { await a.locator("form.offerform, form").getByRole("button", { name: "Add startup" }).click(); await a.locator("dialog").getByText(email).waitFor(); };
  await fill("Founder’s email", email); await fill("Startup name", name); await fill("What they sell, in one line", "Hot chai by the library"); await fill("Where people order", "https://wa.me/919811122233");
  await fill("Campus rate %", "5"); await fill("Amount ₹", "5000"); await fill("Bank reference", `UTR ${tag}`); await shot(a, "s-form");
  for (const w of [390, 320]) { await a.setViewportSize({ width: w, height: 800 }); await shot(a, `s-form-${w}`); } await a.setViewportSize({ width: 1440, height: 860 });
  await send(); await shot(a, "s-ask"); await a.getByRole("button", { name: "Cancel" }).click(); expect(await a.getByRole("heading", { name: "Add a startup" }).isVisible(), "cancelling left the form");
  await send(); await a.locator("dialog").getByRole("button", { name: "Add startup" }).click(); await a.getByRole("alert").getByText("campus rate").waitFor(); await shot(a, "s-error");
  await fill("Campus rate %", "15"); await send(); await a.locator("dialog").getByRole("button", { name: "Add startup" }).click();
  await a.getByRole("heading", { name }).waitFor(); await a.getByText("Not connected yet").waitFor(); await a.getByText("₹5,000").waitFor(); await shot(a, "s-added"); expect(!(await listed()), "shown before its store was connected");
  step = "founder takes over"; const f = await open(390); await signIn(f, email, "/", biz); await f.getByText(name).first().waitFor(); await shot(f, "s-founder");
  step = "founder connects"; await f.goto(`${biz}/connect`);
  await f.getByRole("radio", { name: /In chats or in person/ }).check(); await f.getByLabel("WhatsApp number customers reach you on").fill("9811122233"); await f.getByRole("button", { name: "Continue" }).click(); await f.getByRole("button", { name: "Start the test" }).click();
  const six = (await f.getByText("Your test code is").locator("b").textContent()).trim(); await shot(f, "s-connect");
  await f.goto(`${biz}/sale`); await f.getByLabel("Customer’s code").fill(six); await f.getByLabel(/What they paid/).fill("100"); await f.getByRole("button", { name: "Add sale" }).click(); await f.getByText("Test order received").waitFor();
  step = "shopper finds it"; expect(await listed(), "connected and funded, but not in the shop");
  const s = await open(390); for (let i = 0; i < 15; i++) { await s.goto(`${base}/b/${slug}`); if (await s.getByRole("button", { name: /Shop and get 10% back/ }).isVisible()) break; await s.waitForTimeout(1500); } await s.getByRole("button", { name: /Shop and get 10% back/ }).waitFor(); await shot(s, "s-shop");
  step = "team sees it selling"; await a.reload(); await a.getByText("Selling").first().waitFor(); await a.goto(`${admin}/activity`); await a.getByText("Added a startup").first().waitFor();
} catch (e) { errors.push(`${step}: ${e.message.split("\n").slice(0, 3).join(" ")}`); }
await browser.close();
if (errors.length) { console.log([...new Set(errors)].join("\n")); process.exit(1); }
console.log("Adding a startup works, from the admin app to the shop.");
