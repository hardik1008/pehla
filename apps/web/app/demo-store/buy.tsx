"use client";
import { inr } from "@cashvapas/shared";
import Link from "next/link";
import { useState } from "react";
export function Buy({ clickId, price }: { clickId?: string; price: number }) {
  const [done, setDone] = useState(""), [busy, setBusy] = useState(false);
  if (!clickId) return <p>Open this store from an offer to earn cashback.</p>;
  if (done) return <p role="status">{done} <Link href="/wallet">See your wallet</Link></p>;
  return <button className="btn big" disabled={busy} onClick={async () => { setBusy(true); const r = await fetch("/api/dev/order", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clickId, amountPaise: price * 100 }) }); setBusy(false); setDone(r.ok ? "Order placed and reported to Cashvapas." : "The order couldn’t be reported."); }}>Place order for {inr(price * 100)}</button>;
}
