// A stand-in for Razorpay on your own machine: a payment page, withdrawals and signed messages back. No real money.
//   node e2e/fake-razorpay.mjs     then start the API with the four values it prints
import { createHmac } from "node:crypto";
import { createServer } from "node:http";
const PORT = 4977, API = process.env.API_URL ?? "http://localhost:4000", links = new Map(), payouts = new Map();
const hook = (event, payload) => { const raw = JSON.stringify({ entity: "event", event, payload: Object.fromEntries(Object.entries(payload).map(([k, entity]) => [k, { entity }])) }); return fetch(`${API}/v1/razorpay/webhook`, { method: "POST", headers: { "content-type": "application/json", "x-razorpay-signature": createHmac("sha256", "whsec").update(raw).digest("hex") }, body: raw }); };
createServer(async (req, res) => {
  let body = ""; for await (const c of req) body += c;
  const json = (o, code = 200) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(o)); }, [, , kind, id] = req.url.split("/");
  if (req.url.startsWith("/pay/")) {
    const l = links.get(kind); if (!l) return json({}, 404);
    if (req.method === "POST") {
      if (!body.includes("fail")) { Object.assign(l, { status: "paid", amount_paid: l.amount, payments: [{ payment_id: `pay_${l.id}`, status: "captured", amount: l.amount }] }); if (!body.includes("quiet")) setTimeout(() => hook("payment_link.paid", { payment_link: l, payment: { id: `pay_${l.id}`, fee: Math.round(l.amount * 0.0236), amount: l.amount } }), 1500); }
      else l.status = "cancelled";
      res.writeHead(303, { location: `${l.callback_url}&razorpay_payment_link_status=${l.status}` }); return res.end();
    }
    res.writeHead(200, { "content-type": "text/html" }); return res.end(`<h1>Test payment of ₹${l.amount / 100}</h1><form method="post"><button name="r" value="ok">Pay</button><button name="r" value="fail">Cancel</button></form>`);
  }
  if (kind === "payment_links" && req.method === "POST") { const b = JSON.parse(body), l = { ...b, id: `plink_${Date.now()}${links.size}`, status: "created", amount_paid: 0, payments: null }; l.short_url = `http://localhost:${PORT}/pay/${l.id}`; links.set(l.id, l); return json(l); }
  if (kind === "payment_links") return links.has(id) ? json(links.get(id)) : json({ error: { description: "Not found" } }, 404);
  // The day's lists, and one item by name, for comparing our books with theirs.
  const u = new URL(req.url, "http://x"), part = (l) => { const skip = +u.searchParams.get("skip") || 0, count = +u.searchParams.get("count") || 10, items = l.slice(skip, skip + count); return json({ entity: "collection", count: items.length, items }); }, day = (x) => x.created_at >= +u.searchParams.get("from") && x.created_at <= +u.searchParams.get("to");
  if (req.method === "GET" && /^\/v1\/(payments|payouts|settlements)/.test(u.pathname)) {
    const [, , what, one] = u.pathname.split("/"), all = what === "payments" ? [...links.values()].filter((l) => l.status === "paid").map((l) => ({ id: `pay_${l.id}`, amount: l.amount, amount_refunded: 0, status: "captured", created_at: Math.floor(+l.id.slice(6, 19) / 1000) })) : what === "payouts" ? [...payouts.values()].map((p) => ({ ...p, created_at: Math.floor(+p.id.split("_")[1] / 1000) })) : [];
    if (!one) return part(all.filter(day)); const x = all.find((i) => i.id === one); return x ? json(x) : json({ error: { description: "Not found" } }, 404);
  }
  if (kind === "payouts" && req.method === "POST") {
    const b = JSON.parse(body), key = req.headers["x-payout-idempotency"];
    if (!payouts.has(key)) { const p = { id: `pout_${Date.now()}_${payouts.size}`, entity: "payout", amount: b.amount, reference_id: b.reference_id, status: "processing", utr: null, fees: 472 }; payouts.set(key, p); setTimeout(() => { Object.assign(p, b.fund_account.vpa.address.startsWith("fail") ? { status: "reversed", status_details: { description: "The bank refused it" } } : { status: "processed", utr: `UTR${Date.now()}` }); hook(`payout.${p.status}`, { payout: p }); }, 1500); }
    return json(payouts.get(key));
  }
  json({ error: { description: "Not found" } }, 404);
}).listen(PORT, () => console.log(`RAZORPAY_URL=http://localhost:${PORT} RAZORPAY_KEY_ID=rzp_test_x RAZORPAY_KEY_SECRET=sec RAZORPAY_WEBHOOK_SECRET=whsec RAZORPAYX_ACCOUNT=1`));
