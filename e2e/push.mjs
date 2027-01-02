// Turns push on in a real browser, then hands its service worker a real push message.
// Only the browser vendor's subscription service is faked, because it needs the internet.
import "./only-here.mjs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = process.env.BASE_URL ?? "http://localhost:3000", dir = process.argv[2];
const browser = await chromium.launch({ channel: "chromium" }), ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, permissions: ["notifications"] }), page = await ctx.newPage();
page.setDefaultTimeout(8000); const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.addInitScript(() => {
  let sub = null; const endpoint = "https://fcm.googleapis.com/fcm/send/e2e-" + Math.random().toString(36).slice(2);
  PushManager.prototype.subscribe = async () => (sub = { endpoint, toJSON: () => ({ endpoint, keys: { p256dh: "BPk", auth: "a1" } }), unsubscribe: async () => { sub = null; return true; } });
  PushManager.prototype.getSubscription = async () => sub;
});
await page.goto(`${base}/login?next=/updates`); await page.getByRole("button", { name: "Email", exact: true }).click(); await page.getByLabel("Email", { exact: true }).fill("student@campus.example"); await page.getByRole("button", { name: "Email me a code" }).click();
await page.getByLabel("Code").fill((await page.getByText("Development only").textContent()).match(/\d{6}/)[0]); await page.locator("form .btn").first().click(); await page.waitForURL("**/updates");
await page.getByRole("button", { name: "Turn on notifications" }).click(); await page.getByText("Notifications are on").waitFor();
const sw = page.getByRole("switch", { name: /^Drops/ }); const saved = page.waitForResponse("**/push/topics"); await sw.click(); await saved; if (await sw.isChecked()) errors.push("switch did not turn off");
const again = page.waitForResponse("**/push/topics"); await sw.click(); await again;
if (dir) { await page.screenshot({ path: `${dir}/push.png` }); await page.setViewportSize({ width: 390, height: 844 }); await page.screenshot({ path: `${dir}/m-push.png` }); }
await page.getByRole("button", { name: "Send a test" }).click(); await page.getByText("Sent. It should arrive").waitFor();
const cdp = await ctx.newCDPSession(page); let reg; cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => { reg = e.registrations.find((r) => !r.isDeleted) ?? reg; });
await cdp.send("ServiceWorker.enable"); await page.waitForTimeout(400);
await cdp.send("ServiceWorker.deliverPushMessage", { origin: base, registrationId: reg.registrationId, data: JSON.stringify({ title: "₹216 unlocked", body: "Your cashback from Tapri Labs is ready to withdraw.", href: "/wallet", tag: "e1" }) });
await page.waitForTimeout(600);
const shown = await page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ title: n.title, body: n.body, href: n.data.href })));
if (shown.length !== 1 || shown[0].title !== "₹216 unlocked" || shown[0].href !== "/wallet") errors.push(`unexpected notification: ${JSON.stringify(shown)}`);
await page.getByRole("button", { name: "Turn off here" }).click(); await page.getByRole("button", { name: "Turn on notifications" }).waitFor();
await browser.close(); console.log(errors.length ? errors.join("\n") : "Push test passed: subscribed, switched topics, and showed a notification."); process.exit(errors.length ? 1 : 0);
