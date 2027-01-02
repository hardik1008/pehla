// The mobile app's main journey, run against its browser preview.
// First: cd apps/mobile && npx expo export -p web --output-dir ../../.mobile-preview
import "./only-here.mjs";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const root = process.env.PREVIEW ?? ".mobile-preview", out = process.env.SHOTS, email = process.env.EMAIL;
if (out) mkdirSync(out, { recursive: true });
const types = { js: "text/javascript", html: "text/html", ttf: "font/ttf", png: "image/png", jpg: "image/jpeg" };
const srv = http.createServer((q, r) => { let f = root + decodeURIComponent(q.url.split("?")[0]); if (f.includes("..") && !root.startsWith("..") || !existsSync(f) || statSync(f).isDirectory()) f = `${root}/index.html`; r.setHeader("content-type", types[f.split(".").pop()] ?? "text/plain"); r.end(readFileSync(f)); });
await new Promise((ok) => srv.listen(8099, ok));
const b = await chromium.launch({ args: ["--disable-web-security"] }), p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: out ? 2 : 1 }), errors = [];
p.setDefaultTimeout(10_000); p.on("pageerror", (e) => errors.push(e.message));
const shot = async (n) => { if (!out) return; await p.waitForTimeout(700); await p.screenshot({ path: `${out}/${n}.png` }); };
const tab = (n) => p.getByRole("tab", { name: n }).click(), see = (t) => p.getByText(t).filter({ visible: true }).first().waitFor();
let failed;
try {
  await p.goto("http://localhost:8099/"); await p.getByRole("link", { name: /^(Sponsored\. )?Tapri Labs/ }).first().waitFor(); await see("Claim a place"); await shot("m1-discover");
  await p.getByRole("button", { name: "Newest" }).click(); await p.waitForTimeout(500); await p.getByRole("button", { name: "Tech" }).click(); await p.getByRole("link", { name: /^(Sponsored\. )?Tapri Labs/ }).waitFor({ state: "detached" }); await p.getByRole("button", { name: "Everything" }).click();
  await p.getByRole("link", { name: /^Humm Audio/ }).first().click(); await see("From people who bought it"); await shot("m2-startup");
  await p.getByRole("button", { name: /Sign in and get/ }).click();
  if (email) { await p.getByText("Use email instead").click(); await p.getByLabel("Email").fill(email); await p.getByText("Email me a code").click(); }
  else { await p.getByLabel("10-digit mobile number").fill(`9${String(Date.now()).slice(-9)}`); await shot("m3-sign-in"); await p.getByText("Send code on WhatsApp").click(); }
  await p.getByLabel("Code").fill((await p.getByText("Development only").textContent()).match(/\d{6}/)[0]); await p.getByRole("button", { name: "Sign in", exact: true }).last().click();
  const shop = p.getByRole("button", { name: /^Shop and get/ }); await shop.waitFor();
  if (!email) { await p.getByRole("button", { name: "Save Humm Audio" }).last().click(); const [store] = await Promise.all([p.waitForEvent("popup"), shop.click()]); if (!store.url().includes("cashvapas_click=") && !(await store.waitForURL(/cashvapas_click=/).then(() => true))) throw new Error("no tracking code"); await store.close(); }
  await p.goBack(); await tab("Wallet"); await see("Ready to withdraw"); await see("Is an order missing?");
  if (email) { await shot("m4-wallet"); await p.getByRole("button", { name: /You spent/ }).first().click(); await see("You visited the store"); await shot("m5-order"); }
  else {
    await p.getByRole("button", { name: /^Humm Audio/ }).filter({ hasText: "Report" }).click(); await p.getByLabel("Order number").fill("HA-77"); await p.getByLabel(/What you paid/).fill("5999"); await p.getByRole("button", { name: "Report it" }).click(); await see(/Waiting for the startup/);
  }
  await tab("Backed"); await see("Startups you backed"); if (!email) await p.getByRole("link", { name: /Humm Audio/ }).filter({ visible: true }).first().waitFor(); await shot("m6-backed");
  await tab("Profile"); await see("Account settings"); await shot("m7-you"); await p.getByRole("button", { name: /Updates/ }).click(); await see("Hear it first"); await p.goBack(); await see("Account settings");
  if (!email) { await p.getByText("Delete your account").click(); await p.getByRole("button", { name: "Delete my account" }).click(); await see("Your account is deleted"); await p.getByRole("button", { name: "Done" }).click(); await tab("Wallet"); await see("Sign in to see what you’ve earned"); }
  if (errors.length) throw new Error(errors.join("; "));
  console.log("mobile journey ok");
} catch (e) { failed = true; console.error(e.message.slice(0, 600)); if (out) await p.screenshot({ path: `${out}/m-fail.png` }); }
await b.close(); srv.close(); process.exit(failed ? 1 : 0);
