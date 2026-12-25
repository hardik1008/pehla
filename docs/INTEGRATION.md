# Connect a store to Pehla

1. A shopper taps through from Pehla. Your landing link gets `?pehla_click=<id>`. Save it in a first-party cookie for 30 days, and copy it onto the order at checkout.
2. When payment succeeds, your **server** calls `POST /v1/orders`.
3. If the order is cancelled or returned inside the return window, call `POST /v1/orders/reverse`.

Create a secret in the founder studio. Keep it on your server, never in a web page or app.

```js
import { createHmac } from "node:crypto";
async function tellPehla(path, data) {
  const body = JSON.stringify(data), ts = Math.floor(Date.now() / 1000).toString();
  const res = await fetch(process.env.PEHLA_API + path, { method: "POST", body, headers: {
    "content-type": "application/json",
    "x-pehla-brand": process.env.PEHLA_BRAND_ID,
    "x-pehla-timestamp": ts,
    "x-pehla-signature": createHmac("sha256", process.env.PEHLA_SECRET).update(`${ts}.${body}`).digest("hex"),
  }});
  if (!res.ok) throw new Error(`Pehla ${res.status}: ${await res.text()}`);
  return res.json();
}
await tellPehla("/v1/orders", { clickId, orderId: "1042", amountPaise: 54000 }); // ₹540, without delivery
await tellPehla("/v1/orders/reverse", { orderId: "1042" });
```

| Answer | Meaning | Do |
|---|---|---|
| 201 | Recorded | Nothing |
| 200 | Already recorded, nothing changed | Nothing |
| 400 | Bad data, or the click is over 30 days old | Don't retry |
| 401 | Wrong brand id, secret or clock (5 minutes allowed) | Fix, then retry |
| 404 | The click or order isn't yours | Don't retry |
| 409 | Same order id with different details, or cashback already released | Don't retry |
| 429, 5xx, timeout | Temporary | Retry with increasing waits. Retries are safe |

Only whole orders can be reversed for now. For a partial return, contact the Pehla team.
