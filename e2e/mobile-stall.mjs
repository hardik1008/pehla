// The phone app at a stall, run against its browser preview: scan a printed code with a pretend camera, enter the bill, pay, and get cashback
// only when the seller confirms. Then products, help, sharing and updates. Needs the preview from mobile.mjs, `pnpm dev` and a seeded database.
import "./only-here.mjs";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
const need = createRequire(import.meta.url), { chromium } = need("playwright"), { encode } = createRequire(new URL("../apps/business/package.json", import.meta.url))("uqr");
const shop = process.env.BASE_URL ?? "http://localhost:3000", biz = process.env.BUSINESS_URL ?? "http://localhost:3002", admin = process.env.ADMIN_URL ?? "http://localhost:3001", root = process.env.PREVIEW ?? ".mobile-preview", out = process.env.SHOTS, tag = Date.now().toString(36), errors = [];
if (out) mkdirSync(out, { recursive: true });
const types = { js: "text/javascript", html: "text/html", ttf: "font/ttf", png: "image/png", jpg: "image/jpeg" }, tmp = mkdtempSync(join(tmpdir(), "stall-"));
const srv = http.createServer((q, r) => { let f = root + decodeURIComponent(q.url.split("?")[0]); if (f.includes("..") && !root.startsWith("..") || !existsSync(f) || statSync(f).isDirectory()) f = `${root}/index.html`; r.setHeader("content-type", types[f.split(".").pop()] ?? "text/plain"); r.end(readFileSync(f)); });
await new Promise((ok) => srv.listen(8098, ok));
/** A one-picture film of a QR code, which Chromium plays as if a camera saw it. */
function film(text, name) {
  const w = 640, h = 480, { data, size } = encode(text, { ecc: "Q", border: 4 }), k = Math.floor(h / size), x0 = (w - k * size) >> 1, y0 = (h - k * size) >> 1, y = Buffer.alloc(w * h, 235), uv = Buffer.alloc(w * h / 2, 128);
  data.forEach((row, r) => row.forEach((on, c) => { if (on) for (let i = 0; i < k; i++) y.fill(16, (y0 + r * k + i) * w + x0 + c * k, (y0 + r * k + i) * w + x0 + c * k + k); }));
  const f = join(tmp, `${name}.y4m`); writeFileSync(f, Buffer.concat([Buffer.from(`YUV4MPEG2 W${w} H${h} F10:1 Ip A1:1 C420jpeg\n`), ...[0, 1].flatMap(() => [Buffer.from("FRAME\n"), y, uv])])); return f;
}
const browsers = [], phone = async (camera) => {
  const b = await chromium.launch({ args: ["--disable-web-security", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${camera}`] }); browsers.push(b);
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: out ? 2 : 1, permissions: ["camera"] }), p = await c.newPage(); p.setDefaultTimeout(12_000); p.on("pageerror", (e) => errors.push(e.message));
  // The browser preview fetches its code reader from the internet. Phones have their own, so serve the installed copy here.
  await c.route(/zxing_reader\.wasm/, (r) => r.fulfill({ contentType: "application/wasm", body: readFileSync(new URL("../node_modules/zxing-wasm/dist/reader/zxing_reader.wasm", import.meta.url)) })); return p;
};
const desk = await chromium.launch(); browsers.push(desk);
const signIn = async (at, email) => { const p = await (await desk.newContext()).newPage(); await p.goto(at === admin ? at : `${at}/login`); const pick = p.getByRole("button", { name: "Email", exact: true }), field = at === admin ? p.getByLabel(/work email/i) : p.getByLabel("Email", { exact: true }); p.setDefaultTimeout(15_000); await pick.or(field).first().waitFor(); if (await pick.isVisible()) await pick.click(); await field.fill(email); await p.getByRole("button", { name: "Email me a code" }).click(); await p.getByLabel("Code").fill((await p.getByText("Development only").textContent()).match(/\d{6}/)[0]); await p.locator("form .btn").first().click(); await p.getByLabel("Code").waitFor({ state: "detached" }); return p; };
const post = async (p, at, path, data) => { const r = await p.request.fetch(`${at}/api${path}`, { method: "POST", data, headers: { origin: at } }); if (!r.ok()) throw new Error(`${path}: ${r.status()} ${await r.text()}`); return r.json(); };
const expect = (ok, what) => { if (!ok) errors.push(what); };
let step = "set up the stall", p, failed;
const see = (t) => p.getByText(t).filter({ visible: true }).first().waitFor(), press = (n, role = "button") => p.getByRole(role, { name: n }).filter({ visible: true }).last().click();
const shot = async (n, full) => { await p.waitForTimeout(600); const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); expect(over <= 0, `${n} scrolls sideways by ${over}px`); if (out) await p.screenshot({ path: `${out}/${n}.png`, fullPage: full }); };
/** Another page without a reload, because the browser preview forgets who is signed in. Phones keep that in secure storage. */
const go = (path) => p.evaluate((to) => { history.pushState(null, "", to); dispatchEvent(new PopStateEvent("popstate", { state: null })); }, path);
const answer = async (who) => { await p.getByLabel("Email").fill(who); await p.getByText("Email me a code").click(); await p.getByLabel("Code").fill((await p.getByText("Development only").textContent()).match(/\d{6}/)[0]); await p.getByRole("button", { name: "Sign in", exact: true }).last().click(); };
try {
  const [f, a] = await Promise.all([signIn(biz, "founder@campus.example"), signIn(admin, "admin@campus.example")]), spot = await post(f, biz, "/v1/studio/places", { name: `Desk ${tag}` });
  await post(f, biz, "/v1/studio/products", { name: `Masala chai ${tag}`, about: "A cup, made while you wait.", kind: "product", pricePaise: 4000, photo: null, url: null, available: true });
  const fromCode = async () => (await f.request.get(`${biz}/api/v1/studio/place-orders`).then((r) => r.json())).orders.filter((o) => o.can.confirm && o.items?.some((i) => i.name === `Masala chai ${tag}`));
  const waiting = async () => (await f.request.get(`${biz}/api/v1/studio/place-orders`).then((r) => r.json())).orders.filter((o) => o.can.confirm && o.place === `Desk ${tag}`);
  step = "somebody else's code"; p = await phone(film(`https://somewhere.example/at/${spot.code}`, "other")); await p.goto("http://localhost:8098/scan"); await see("That isn’t a Cashvapas code"); expect(p.url().endsWith("/scan"), "a stranger’s code opened a page");
  step = "scan"; p = await phone(film(`${shop}/at/${spot.code}`, "ours")); await p.goto("http://localhost:8098/"); await press("Scan at a stall"); await p.waitForURL(`**/at/${spot.code}`); await see(`Desk ${tag}`);
  step = "the bill"; const bill = p.getByLabel("Your bill (₹)"); expect(await p.getByRole("button", { name: "Sign in to continue" }).last().isDisabled(), "an empty bill can be sent"); await bill.fill("250"); await see(/once the seller confirms/); await shot("s1-bill");
  step = "sign in and carry on"; const who = `phone-${tag}@mail.example`; await press("Sign in to continue"); await p.getByText("Use email instead").or(p.getByLabel("Email")).first().waitFor(); if (await p.getByText("Use email instead").isVisible()) await p.getByText("Use email instead").click(); await answer(who); await p.getByRole("button", { name: "Continue", exact: true }).waitFor(); expect((await bill.inputValue()) === "250", "signing in lost the bill"); expect((await waiting()).length === 0, "an order was made before they pressed Continue");
  step = "order"; await press("Continue"); await p.waitForURL("**/orders/*"); await see("Waiting for the seller"); await see("Show this to the seller"); await shot("s2-order"); const [one] = await waiting(); expect(one?.amountPaise === 250_00, "the seller didn’t see the order");
  step = "say paid"; await press("I’ve paid"); await p.getByLabel(/UPI reference number/).fill(`REF${tag}`); await shot("s3-paid"); await press("Tell the seller"); await see(/You said you paid by UPI/); await see("You said you paid"); expect(!(await p.innerText("body")).includes("Received by the seller"), "it says the seller was paid on the customer’s word"); await shot("s4-said", true);
  step = "the seller changes the amount"; await post(f, biz, `/v1/studio/place-orders/${one.id}/confirm`, { amountPaise: 200_00 }); await see("says it was ₹200"); await shot("s5-amount"); await press("₹200 is right"); await see(/is on its way/); await see("Received by the seller"); await shot("s6-accepted", true);
  step = "scan again"; await go(`/at/${spot.code}`); await p.getByLabel("Your bill (₹)").fill("60"); await press("Continue"); await p.waitForURL("**/orders/*"); await see("Show this to the seller"); await go(`/at/${spot.code}`); await press("Open your order"); await press("Cancel this order"); await see("Only cancel if you aren’t buying"); await press("Cancel the order"); await see("You cancelled this");
  step = "the list"; await go("/orders"); await see("₹200"); await see("You cancelled this"); await shot("s7-orders");
  step = "the wallet"; await go("/wallet"); await p.getByRole("button", { name: /You spent/ }).first().click(); await see("You scanned their code"); await see("The seller confirmed your payment"); await press("Order details"); await p.waitForURL("**/orders/*");
  step = "ask for help"; await press("Get help with this order", "link").catch(() => press("Get help with this order")); await p.getByLabel("What happened?").fill("I paid twice by mistake."); await press("Send to our team"); await p.waitForURL("**/support/*"); await see("I paid twice by mistake."); const id = p.url().split("/").pop();
  await post(a, admin, `/v1/admin/support/${id}`, { body: "We’ve asked the seller to send one back." }); await go("/orders"); await see("Your orders"); await go(`/support/${id}`); await see("We’ve asked the seller"); await shot("s8-help"); await p.getByLabel("Add to this").fill("Thank you, that helps."); await press("Send"); await see("Thank you, that helps.");
  step = "updates"; await go("/updates"); await see("We’ve answered you"); await shot("s9-updates", true); await press(/We’ve answered you/, "link"); await p.waitForURL(`**/support/${id}`);
  step = "the seller shows a code"; const { offers, items } = await (await f.request.get(`${biz}/api/v1/studio/bills`)).json(), chai = items.find((i) => i.name === `Masala chai ${tag}`), made = await post(f, biz, "/v1/studio/bills", { offerId: offers[0].id, items: [{ productId: chai.id, qty: 3 }] });
  const other = p; p = await phone(film(made.url, "bill")); await p.goto("http://localhost:8098/scan"); await p.waitForURL("**/bill/*"); await see("₹120"); await see("Sign in to continue"); p = other;
  await go(new URL(made.url).pathname); await see("₹120"); await see(new RegExp(`3 × Masala chai ${tag}`)); await shot("s15-seller-code", true); expect((await fromCode()).length === 0, "a code made an order by itself"); await press("Yes, this is my bill"); await p.waitForURL("**/orders/*"); await see("Waiting for the seller"); await shot("s16-from-code"); const [approved] = await fromCode(); expect(approved?.amountPaise === 120_00, "the seller didn’t see the approved bill"); await post(f, biz, `/v1/studio/place-orders/${approved.id}/confirm`, { amountPaise: 120_00 }); await see("Received by the seller");
  step = "the same code again"; await go(new URL(made.url).pathname); await p.waitForURL("**/orders/*");
  step = "products"; await go("/products"); await p.getByLabel("Search", { exact: true }).fill(tag); await p.getByRole("link", { name: new RegExp(`Masala chai ${tag}`) }).first().waitFor(); await shot("s10-products"); await p.getByRole("link", { name: new RegExp(`Masala chai ${tag}`) }).first().click(); await p.waitForURL("**/p/*"); await see(/back to you if you pay ₹40/); await see("Unlocks after"); await shot("s11-product");
  const [store] = await Promise.all([p.waitForEvent("popup"), press(/^Buy and get/)]); await store.close();
  step = "the startup"; await go("/b/humm-audio"); await see("What we checked"); await see("Unlocks after"); await shot("s12-startup", true);
  step = "profile"; await go("/you"); await p.getByRole("button", { name: /Sharing rewards/ }).waitFor(); await see(/with our team|answer/); await shot("s13-profile"); await p.getByRole("button", { name: /Sharing rewards/ }).click(); await see("You haven’t shared anything yet"); await shot("s14-sharing");
  step = "signed out"; p = await phone(film("x", "none")); for (const [at, t] of [["orders", "Sign in to see what you bought."], ["sharing", "Sign in to see your links"], ["updates", "Sign in to see news"], ["support", "Sign in first"]]) { await p.goto(`http://localhost:8098/${at}`); await see(t); }
  await p.goto("http://localhost:8098/at/AAAAAAAAAAAA"); await see("No cashback here");
  if (errors.length) throw new Error(errors.join("; ")); console.log("phone stall journey ok");
} catch (e) { failed = true; console.error(`${step}: ${e.message.slice(0, 900)}`, errors.join("; ").slice(0, 600)); if (out && p) await p.screenshot({ path: `${out}/s-fail.png` }).catch(() => {}); }
await Promise.all(browsers.map((b) => b.close())); srv.close(); rmSync(tmp, { recursive: true, force: true }); process.exit(failed ? 1 : 0);
