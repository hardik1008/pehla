// Plays Telegram for local tests. POST /push with a list of updates, and the bot collects them.
//   node e2e/fake-telegram.mjs, then start the API with the two settings it prints
import { createServer } from "node:http";
export const TOKEN = `4242:${"A".repeat(35)}`, PORT = 4980;
let queue = [], next = Date.now() % 1e9;
createServer(async (req, res) => {
  let body = ""; for await (const c of req) body += c;
  const send = (code, o) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
  if (req.url === "/push") { for (const u of JSON.parse(body)) queue.push({ update_id: next++, ...u }); return send(200, { ok: true }); }
  if (!req.url.startsWith(`/bot${TOKEN}/`)) return send(401, { ok: false, error_code: 401 });
  if (req.url.endsWith("/getMe")) return send(200, { ok: true, result: { id: 4242, username: "cashvapas_deals_bot" } });
  const { offset } = JSON.parse(body || "{}"); if (offset) queue = queue.filter((u) => u.update_id >= offset);
  send(200, { ok: true, result: queue.slice(0, 100) });
}).listen(PORT, "127.0.0.1", () => console.log(`TELEGRAM_BOT_TOKEN=${TOKEN}\nTELEGRAM_URL=http://127.0.0.1:${PORT}`));
