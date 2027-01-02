// Runs the main journey against a seeded development server: node e2e/smoke.mjs [screenshot dir]
import "./only-here.mjs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const dir = process.argv[2], base = process.env.BASE_URL ?? "http://localhost:3000", biz = process.env.BUSINESS_URL ?? "http://localhost:3002", problems = [];
const browser = await chromium.launch();
async function open(width, height, colorScheme = "light") {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme }), page = await ctx.newPage(); page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => problems.push(`${page.url()} ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") problems.push(`${page.url()} ${m.location().url} ${m.text()}`); });
  const shot = async (name, full = false) => {
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (wide > 0) problems.push(`${name}: scrolls sideways by ${wide}px`);
    if (dir) { await page.waitForTimeout(350); await page.screenshot({ path: `${dir}/${name}.png`, fullPage: full }); }
  };
  const login = async (email) => {
    await page.getByRole("button", { name: "Email", exact: true }).click(); await page.getByLabel("Email", { exact: true }).fill(email); await page.getByRole("button", { name: "Email me a code" }).click();
    const code = (await page.getByText("Development only").textContent()).match(/\d{6}/)[0];
    await page.getByLabel("Code").fill(code); await page.locator("form .btn").first().click();
  };
  return { page, shot, login };
}
const d = await open(1280, 860);
await d.page.goto(base); await d.shot("home", true);
await d.page.getByRole("link", { name: /Kavach Skin/ }).first().click(); await d.page.waitForURL("**/b/kavach-skin");
await d.page.getByRole("button", { name: /Sign in and get 15% back/ }).click(); await d.shot("login");
await d.login("student@campus.example"); await d.page.waitForURL("**/b/kavach-skin");
await d.page.getByRole("button", { name: "Shop and get 25% back" }).waitFor(); await d.shot("brand", true);
await d.page.getByRole("button", { name: "Shop and get 25% back" }).click(); await d.page.getByText("Taking you to Kavach Skin").waitFor(); await d.shot("leaving"); await d.page.waitForURL("**/demo-store**");
await d.page.getByRole("button", { name: /Place order/ }).click(); await d.page.getByRole("link", { name: "See your wallet" }).click();
await d.page.getByText("₹162.25").first().waitFor(); await d.shot("wallet", true);
await d.page.getByLabel("Amount in rupees").fill("100"); await d.page.getByLabel("UPI ID").fill("student@bank");
await d.page.getByRole("button", { name: "Withdraw" }).click(); await d.page.getByText("is on its way to").waitFor();

await d.page.getByRole("link", { name: /Updates/ }).click(); await d.page.getByText("₹162.25 is on its way").first().waitFor(); await d.shot("updates", true);
const r = await open(1280, 860);
await r.page.goto(`${base}/login?next=/`); await r.login(`drop${Date.now()}@mail.example`); await r.page.getByRole("button", { name: "Remind me" }).click(); await r.page.getByRole("button", { name: "We’ll remind you" }).waitFor();
await r.page.getByRole("button", { name: "Claim a place" }).click(); await r.page.waitForURL("**/demo-store**"); await r.page.goto(base);
await r.page.getByText("Your place is held for").waitFor(); await r.shot("drops"); await r.page.getByRole("button", { name: "Go to the store" }).click(); await r.page.waitForURL("**/demo-store**");
await r.page.getByRole("button", { name: /Place order/ }).click(); await r.page.getByRole("link", { name: "See your wallet" }).click(); await r.page.getByText("₹399.50").first().waitFor();
await r.page.goto(base); await r.page.getByText("You got one").waitFor();

const f = await open(1280, 860);
await f.page.goto(`${biz}/login`); await f.login("founder@campus.example");
await f.page.getByText("Funds left").waitFor(); await f.shot("studio", true);
await f.page.goto(`${biz}/offers/new`); await f.page.getByLabel("Title").fill("Festival cashback"); await f.page.getByText("More options").click(); await f.page.getByLabel("Link shoppers land on").fill("http://localhost:3000/demo-store?x=1");
await f.shot("offer-form", true); await f.page.getByRole("button", { name: "Send for review" }).click(); await f.page.locator("main").getByText("Being checked", { exact: true }).first().waitFor();
await f.page.getByRole("link", { name: "New drop" }).click(); await f.page.getByLabel("Starts").fill(new Date(Date.now() + (3 + Math.random() * 300) * 864e5).toISOString().slice(0, 16)); await f.shot("drop-form", true); await f.page.getByRole("button", { name: "Send for review" }).click(); await f.page.getByText(/for 50 buyers/).first().waitFor();

const m = await open(390, 844);
await m.page.goto(base); await m.shot("m-home", true); await m.page.goto(`${base}/b/tapri-labs`); await m.shot("m-brand", true);
await m.page.goto(`${biz}/login`); await m.login(`new${Date.now()}@mail.example`); await m.page.getByText("How do you sell?").first().waitFor(); await m.shot("m-setup", true);
await m.page.goto(`${base}/wallet`); await m.page.getByText("Your first cashback").waitFor(); await m.shot("m-wallet", true);
await m.page.goto(`${base}/`); await Promise.all([m.page.waitForResponse("**/parchi/save"), m.page.getByRole("button", { name: "Save Parchi" }).click()]); await m.page.goto(`${base}/backed`); await m.page.getByRole("link", { name: "Parchi" }).waitFor(); await m.shot("m-backed", true);
const k = await open(1280, 860, "dark"); await k.page.goto(base); await k.shot("dark-home", true);
await browser.close();
console.log(problems.length ? problems.join("\n") : "Smoke test passed: no errors, no sideways scroll.");
process.exit(problems.length ? 1 : 0);
