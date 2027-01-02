# Connect a store to Cashvapas

Every store goes through the same engine (`apps/api/src/connect`). It sends shoppers out with a code, hears about their orders, and hides the store's offers whenever that stops working.

| How they sell | Shoppers are sent with | Orders come back by |
|---|---|---|
| Shopify | `cashvapas_click` in the address | Webhooks for paid, cancelled and refunded orders |
| WooCommerce | `cashvapas_click` in the address | The "Order updated" webhook |
| Own website | `cashvapas_click` in the address | Signed calls from their server |
| Instagram, WhatsApp | A six-letter code | The founder types the code and amount in Cashvapas Business, or answers yes when the shopper says they paid |
| Bigger stores, through an affiliate network | The network's link, with our code as the sub ID | The network's postback |

## Going live
Nobody can send shoppers to a store until it passes a test in Cashvapas Business. The checks are: the landing page opens and keeps our code, a test order arrives, the same order sent twice counts once, and a return arrives. Shopify and WooCommerce skip the "twice" check. Chat stores and networks need only the test order. Test orders never touch money.

After that we open the landing page about every six hours. Three failures in a row hide the offers, tell the founder, and start checks every ten minutes until it recovers. We also notice silence: if a store's own history says at least ten orders should have come and none did, it is hidden too, until a new test passes.

## Chat sellers: both sides confirm
A chat seller pays for every order they report, so we don't rely on them alone. After paying, the shopper opens the wallet and enters the amount, and a UPI reference if they have one. If they forget, we ask them once the next day.

The seller answers yes or no in Cashvapas Business, or with a button on WhatsApp if they agreed to updates there. No answer within 72 hours sends it to our team, who decide. After a no, the shopper can ask our team. While the shopper's amount is waiting, the seller can't enter one more than 30% lower for the same code. A code pays once, whoever reports it first.

A person decides instead of the clock when the shopper has already won three times by silence in 90 days, or when the same shopper has a similar order from that seller in the last week.

**When the seller gets it wrong.** If a seller enters too little, or marks a real order as returned, the shopper opens that order in the wallet and asks us to check. The cashback waits while we look. If we agree, the same order is put right at the rate it had, and the seller can't undo it. Each order gets one look, within 30 days and before its cashback unlocks.

**Sellers who keep getting it wrong.** The team gets an alert when, in 90 days, we sided with the shopper twice, the seller left three claims unanswered, or half of six or more orders came back. The store's page in the admin app shows the counts. Suspending is always a person's decision.

## Own website
Save `cashvapas_click` in a first-party cookie for 30 days and copy it onto the order at checkout. When payment succeeds, call us from your **server**. Founders see this guide at `/connect-guide`.

```js
import { createHmac } from "node:crypto";
async function tellCashvapas(path, data) {
  const body = JSON.stringify(data), ts = Math.floor(Date.now() / 1000).toString();
  const res = await fetch(process.env.CASHVAPAS_API + path, { method: "POST", body, headers: {
    "content-type": "application/json",
    "x-cashvapas-brand": process.env.CASHVAPAS_BRAND_ID,
    "x-cashvapas-timestamp": ts,
    "x-cashvapas-signature": createHmac("sha256", process.env.CASHVAPAS_SECRET).update(`${ts}.${body}`).digest("hex"),
  }});
  if (!res.ok) throw new Error(`Cashvapas ${res.status}: ${await res.text()}`);
  return res.json();
}
await tellCashvapas("/v1/orders", { clickId, orderId: "1042", amountPaise: 54000 }); // ₹540, without delivery
await tellCashvapas("/v1/orders/refund", { orderId: "1042", refundId: "r1", amountPaise: 18000 }); // part of it
await tellCashvapas("/v1/orders/reverse", { orderId: "1042" }); // all of it
```

| Answer | Meaning | Do |
|---|---|---|
| 201 | Recorded | Nothing |
| 200 | Already recorded, nothing changed | Nothing |
| 400 | Bad data, or the click is over 30 days old | Don't retry |
| 401 | Wrong brand id, secret or clock (5 minutes allowed) | Fix, then retry |
| 404 | The click or order isn't yours, or a return got here before its order | Retry a return once, after its order succeeds |
| 409 | Same order id with different details, or cashback already released | Don't retry |
| 429, 5xx, timeout | Temporary | Retry with increasing waits. Retries are safe |

## Affiliate networks
For what each big store allows, see [big stores](BIG-STORES.md).

Partner stores are added in the admin app. The tracking link needs `{click}` where the sub ID goes, and can use `{url}` for the landing page. The app then shows a postback address with a password in it. Networks name their fields differently, so the four names are set per store. Cashback goes on hold like any other, and unlocks only while the partner's paid balance covers it.

## Not yet tried with real services
Signatures, repeats, returns and refunds are tested with messages we wrote ourselves. The field names we read from Shopify (`landing_site`, `note_attributes`, `subtotal_price`, `refund_line_items`) and WooCommerce (`_wc_order_attribution_session_entry`, `refunds`) have not been checked against a real store. Connect one real store of each kind before launch.
