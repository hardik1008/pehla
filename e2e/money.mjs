// A founder pays in, sponsors an offer, and a shopper's withdrawal sends itself. Needs a seeded database, and the API started against e2e/fake-razorpay.mjs.
import "./only-here.mjs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const WEB = process.env.BASE_URL ?? "http://localhost:3000", ADMIN = process.env.ADMIN_URL ?? "http://localhost:3001", BIZ = process.env.BUSINESS_URL ?? "http://localhost:3002", OUT = process.argv[2] ?? "/tmp";
const browser = await chromium.launch(), bad = [];
const ok = (what, x) => { console.log(x ? "✓" : "✗", what); if (!x) bad.push(what); };
const open = async (size = { width: 1280, height: 900 }) => { const c = await browser.newContext({ viewport: size, acceptDownloads: true }), p = await c.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => bad.push(`page error ${e.message}`)); return p; };
const code = async (p) => { await p.waitForFunction(() => /\b\d{6}\b/.test(document.body.innerText)); const c = (await p.innerText("body")).match(/\b\d{6}\b/)[0]; const i = p.locator("input.code"); if ((await i.inputValue()) !== c) await i.fill(c); };
const signIn = async (p, email, next, at = WEB) => { await p.goto(`${at}/login?next=${next}`); const byEmail = p.getByRole("button", { name: "Email", exact: true }); if (await byEmail.count()) await byEmail.click(); await p.locator('input[type="email"]').fill(email); await p.locator("form button.btn").first().click(); await code(p); await p.locator("form button.btn").first().click(); await p.waitForURL(`${at}${next}*`); };
const wide = async (p, name) => { const w = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(`${name} fits the screen`, w <= 0); };

await Promise.all([(async () => {
  const p = await open(); await signIn(p, "founder@campus.example", "/money", BIZ);
  const left = async () => +(await p.locator(".sum").first().innerText()).replace(/[^\d.]/g, ""), before = await left();
  await p.locator("#topup").fill("2500"); await p.getByRole("button", { name: "Go to payment" }).click(); await p.getByRole("button", { name: "Pay" }).click();
  await p.getByText("Your payment arrived").waitFor(); await p.waitForFunction((n) => Math.abs(+document.querySelector(".sum").textContent.replace(/[^\d.]/g, "") - n) < 0.01, before + 2500); ok("the top-up is credited once", Math.abs((await left()) - before - 2500) < 0.01);
  ok("reloading doesn’t check again", !p.url().includes("topup="));
  await p.screenshot({ path: `${OUT}/money-studio.png`, fullPage: true });
  await p.locator("#topup").fill("900"); await p.getByRole("button", { name: "Go to payment" }).click(); await p.getByRole("button", { name: "Cancel" }).click();
  await p.getByText("You haven’t been charged").waitFor(); ok("a cancelled payment changes nothing", Math.abs((await left()) - before - 2500) < 0.01);
  await p.goto(`${BIZ}/offers`); await p.getByRole("button", { name: "Sponsor an offer" }).click(); await p.locator("#p-days").fill("3");
  await p.locator(".offerform").screenshot({ path: `${OUT}/money-sponsor.png` }); await p.getByRole("button", { name: /^Pay ₹900/ }).click(); await p.getByText("At the top until").waitFor(); ok("the place is bought", true);
  await p.waitForTimeout(16000); await p.goto(WEB); await p.waitForTimeout(300); await p.reload(); await p.locator(".ad").first().waitFor();
  ok("two sponsored cards, both labelled", (await p.locator(".ad").count()) === 2);
  const names = await p.locator(".card h3 a").evaluateAll((l) => l.map((a) => a.pathname)); ok("no startup is listed twice", new Set(names).size === names.length); await p.goto(`${WEB}/explore`); ok("paid places come first in Explore too", (await p.locator(".grid > *").first().locator(".ad").count()) === 1);
  await p.locator(".filters").scrollIntoViewIfNeeded(); await p.screenshot({ path: `${OUT}/money-shop.png` });
  await p.locator("#campus").selectOption({ label: "Sample Campus West" }); await p.getByRole("heading", { name: "Startups at Sample Campus West" }).waitFor(); await p.waitForFunction(() => document.querySelectorAll(".card").length === 3); ok("the campus filter works", true);
  await p.setViewportSize({ width: 390, height: 844 }); await wide(p, "the shop on a phone"); await p.locator("#feed").scrollIntoViewIfNeeded(); await p.screenshot({ path: `${OUT}/money-shop-phone.png` }); await p.goto(`${BIZ}/money`); await p.locator("#topup").waitFor(); await wide(p, "adding money on a phone");
})(), (async () => {
  const p = await open({ width: 390, height: 844 }); await signIn(p, "student@campus.example", "/wallet");
  const take = async (upi) => { await p.locator("input").nth(0).waitFor(); const f = p.locator("form:has(button:has-text('Withdraw'))"); await f.locator("input").nth(0).fill("100"); await f.locator("input").nth(1).fill(upi); await f.locator("button.btn").click(); };
  await take("student@bank"); let paid = false;
  for (let i = 0; i < 25 && !paid; i++) { await p.waitForTimeout(1500); await p.reload(); await p.locator("h1").waitFor(); await p.waitForTimeout(400); paid = /student@bank[\s\S]{0,60}(Paid|Sent)|(Paid|Sent)[\s\S]{0,60}student@bank/i.test(await p.innerText("main")); }
  ok("a withdrawal sends itself", paid); await p.screenshot({ path: `${OUT}/money-wallet.png`, fullPage: true });
  await p.goto(`${WEB}/account`); const [d] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: "Download my data" }).click()]); ok("people can download their data", d.suggestedFilename() === "my-cashvapas-data.json");
})(), (async () => {
  const p = await open(); await p.goto(ADMIN); await p.locator('input[type="email"]').fill("admin@campus.example"); await p.locator("form button").click(); await code(p); await p.locator("form button").click(); await p.locator(".side").waitFor();
  for (const [name, wait] of [["Growth", "Do people come back?"], ["Campuses", "Add a campus"], ["Withdrawals", "Ordinary withdrawals"]]) { await p.locator(".side").getByRole("link", { name: new RegExp(`^${name}`) }).click(); await p.getByText(wait).first().waitFor(); await p.waitForTimeout(500); await wide(p, name); await p.screenshot({ path: `${OUT}/money-admin-${name.toLowerCase()}.png`, fullPage: true }); }
  await p.getByRole("button", { name: "Send it" }).first().click(); await p.getByRole("button", { name: "Send it" }).last().click(); await p.getByText("On their way").waitFor(); ok("the team can release a held withdrawal", true);
  await p.getByRole("button", { name: "Pause all" }).click(); await p.getByRole("button", { name: "Pause", exact: true }).click(); await p.getByText("Paused. Nothing").waitFor(); await p.getByRole("button", { name: "Resume" }).click(); await p.getByRole("button", { name: "Pause all" }).waitFor(); ok("the brake works", true);
  await p.locator(".side").getByText("Campuses", { exact: true }).click(); await p.locator("#c-name").fill("Test Campus"); await p.locator("#c-city").fill("Goa"); await p.locator("#c-dom").fill("gmail.com"); await p.getByRole("button", { name: "Add campus" }).click(); await p.getByText("Anyone can get an address on gmail.com").waitFor(); ok("open email domains are refused", true);
  await p.locator(".side").getByText("Growth", { exact: true }).click(); const [d] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: "Fees to invoice" }).click()]); ok("the accountant’s file downloads", /^cashvapas-fees-/.test(d.suggestedFilename()));
  await p.setViewportSize({ width: 390, height: 844 }); await wide(p, "growth on a phone"); await p.screenshot({ path: `${OUT}/money-admin-growth-phone.png` });
})()].map((x) => x.catch((e) => { console.log(e.stack.split("\n").filter((l) => l.includes("money.mjs")).join()); bad.push(e.message.slice(0, 300)); })));
await browser.close(); console.log(bad.length ? `\n${bad.length} problems\n${bad.join("\n")}` : "\nall good"); process.exit(bad.length ? 1 : 0);
