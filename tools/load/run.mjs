// How fast the API answers with a year of made-up business behind it. Needs a database filled by fill.sql and the API running on it.
// node tools/load/run.mjs [people at once] [seconds each]     API=http://localhost:4200
// It only ever talks to this computer, and stays under the API's own limits by sending a different address for each person.
import { createHash } from "node:crypto";
const api = process.env.API ?? "http://localhost:4200", people = Number(process.argv[2] ?? 50), seconds = Number(process.argv[3] ?? 8);
if (!/^(localhost|127\.0\.0\.1)$/.test(new URL(api).hostname)) { console.log("This is only for a copy on your own computer."); process.exit(1); }
const id = (s) => createHash("md5").update(s).digest("hex").replace(/(.{8})(.{4}).(.{3}).(.{3})(.{12})/, "$1-$2-4$3-8$4-$5"), rnd = (n) => 1 + Math.floor(Math.random() * n);
const place = (i) => createHash("md5").update(`code${i}`).digest("hex").replace(/0/g, "G").replace(/1/g, "H").slice(0, 12).toUpperCase();
/** Anything but a yes here means the test itself is wrong, except a second order at a stall where one is waiting. */
const FINE = new Set(["200", "409"]);
const LIMIT = { read: 300, write: 600 }; // milliseconds that 95 of 100 answers should beat
const FLOWS = [
  ["Explore startups", "read", () => ["GET", "/v1/offers"]], ["Search", "read", () => ["GET", `/v1/offers?q=shop ${rnd(300)}`]], ["Open now, 10% or more", "read", () => ["GET", "/v1/offers?open=1&rate=10&sells=person"]],
  ["Products", "read", () => ["GET", "/v1/products"]], ["A startup’s page", "read", () => ["GET", `/v1/brands/load-${rnd(300)}`]], ["A stall’s code", "read", () => ["GET", `/v1/at/${place(rnd(300))}`]],
  ["Wallet", "read", (u) => ["GET", "/v1/wallet", u]], ["Every order", "read", (u) => ["GET", "/v1/my-orders", u]], ["Founder’s home", "read", () => ["GET", "/v1/studio", rnd(300)]], ["Founder’s orders", "read", () => ["GET", "/v1/studio/orders", rnd(300)]],
  ["Start a visit", "write", () => ["POST", "/v1/clicks", 300 + rnd(19700), { offerId: id(`o${rnd(300)}-${rnd(2)}`) }]],
  ["Place a stall order", "write", () => { const u = 300 + rnd(19700), b = rnd(300); return ["POST", `/v1/at/${place(b)}/orders`, u, { offerId: id(`o${b}-${rnd(2)}`), amountPaise: 10000 + rnd(50000), key: crypto.randomUUID() }]; }]];
let slow = 0, broken = 0, odd = 0; const rows = [];
for (const [name, kind, make] of FLOWS) {
  const took = [], codes = {}, until = Date.now() + seconds * 1000, t0 = Date.now();
  await Promise.all(Array.from({ length: people }, async (_, n) => { while (Date.now() < until) {
    const [method, path, u, body] = make(300 + ((n * 37) % 1700) + 1), t = performance.now();
    const r = await fetch(api + encodeURI(path), { method, body: body && JSON.stringify(body), headers: { "x-forwarded-for": `10.${rnd(250)}.${rnd(250)}.${rnd(250)}`, "x-client": "mobile", ...(body && { "content-type": "application/json" }), ...(u && { authorization: `Bearer load-${u}` }) } }).catch(() => ({ status: 0, arrayBuffer: async () => {} })); await r.arrayBuffer();
    took.push(performance.now() - t); codes[r.status] = (codes[r.status] ?? 0) + 1;
  } }));
  took.sort((a, b) => a - b); const at = (p) => Math.round(took[Math.min(took.length - 1, Math.floor(took.length * p))]), failed = Object.entries(codes).filter(([c]) => c === "0" || c >= 500).reduce((n, [, x]) => n + x, 0);
  if (at(0.95) > LIMIT[kind]) slow++; if (failed) broken++;
  if (Object.entries(codes).some(([c, x]) => !FINE.has(c) && x > took.length / 50)) odd++;
  rows.push({ what: name, "a second": Math.round(took.length / ((Date.now() - t0) / 1000)), "half under": at(0.5), "95% under": at(0.95), "99% under": at(0.99), failed, answers: Object.entries(codes).map(([c, x]) => `${c}×${x}`).join(" ") });
}
console.log(`${people} people at once, ${seconds} seconds each. Times are milliseconds.`); console.table(rows);
if (odd) { console.log(`${odd} were mostly refused, so their times mean nothing. Look at the answers.`); process.exit(1); }
console.log(broken ? `${broken} of them failed.` : slow ? `Nothing failed. ${slow} slower than we want.` : "Nothing failed, and everything was fast enough."); process.exit(broken || slow ? 1 : 0);
