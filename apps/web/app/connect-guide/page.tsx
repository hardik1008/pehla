import type { Metadata } from "next";
export const metadata: Metadata = { title: "Connect your own website", description: "How a startup’s website reports orders to Cashvapas." };
const ANSWERS = [["201", "Recorded", "Nothing"], ["200", "Already recorded", "Nothing"], ["400", "Bad data, or the visit is over 30 days old", "Don’t retry"], ["401", "Wrong brand ID, secret or server clock", "Fix it, then retry"], ["404", "The visit or order isn’t yours", "Don’t retry"], ["409", "Same order number with different details", "Don’t retry"], ["429, 5xx or no answer", "Temporary", "Retry, waiting longer each time"]];
export default function Guide() {
  return <section className="band"><div className="column prose"><h1>Connect your own website</h1>
    <p>For a store you or a developer built. Shopify, WooCommerce, Instagram and WhatsApp don’t need any of this.</p>
    <h2>1. Keep the visit code</h2><p>Shoppers from Cashvapas arrive with <code>cashvapas_click</code> in the address. Save it in a cookie for 30 days and copy it onto the order at checkout.</p>
    <h2>2. Tell us when they pay</h2><p>Call this from your server after payment succeeds. Never put the secret in a web page or an app.</p>
    <pre tabIndex={0}>{`import { createHmac } from "node:crypto";

async function tellCashvapas(path, data) {
  const body = JSON.stringify(data);
  const ts = Math.floor(Date.now() / 1000).toString();
  const res = await fetch(process.env.CASHVAPAS_API + path, {
    method: "POST", body,
    headers: {
      "content-type": "application/json",
      "x-cashvapas-brand": process.env.CASHVAPAS_BRAND_ID,
      "x-cashvapas-timestamp": ts,
      "x-cashvapas-signature":
        createHmac("sha256", process.env.CASHVAPAS_SECRET)
          .update(ts + "." + body).digest("hex"),
    },
  });
  if (!res.ok) throw new Error("Cashvapas " + res.status);
}

// ₹540 of products, without delivery
await tellCashvapas("/v1/orders",
  { clickId, orderId: "1042", amountPaise: 54000 });`}</pre>
    <p>Cashvapas Business shows your own address, brand ID and secret.</p>
    <h2>3. Tell us about returns</h2><pre tabIndex={0}>{`// The whole order was cancelled or returned
await tellCashvapas("/v1/orders/reverse", { orderId: "1042" });

// Part of it was refunded. Use a new refundId each time
await tellCashvapas("/v1/orders/refund",
  { orderId: "1042", refundId: "r1", amountPaise: 18000 });`}</pre>
    <h2>What our answers mean</h2><table><thead><tr><th scope="col">Answer</th><th scope="col">Meaning</th><th scope="col">What to do</th></tr></thead><tbody>{ANSWERS.map(([a, b, c]) => <tr key={a}><td>{a}</td><td>{b}</td><td>{c}</td></tr>)}</tbody></table>
    <p>Sending the same order twice is always safe.</p></div></section>;
}
