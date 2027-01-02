"use client";
import { inr, type AdminOrderRow } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import Link from "next/link";
import { useEffect, useState } from "react";
import { orderState, Tag, when } from "@/components/bits";
import { useDesk } from "@/components/shell";
export default function Orders() {
  const { busy, run } = useDesk(), [f, setF] = useState(""), [found, setFound] = useState<{ q: string; orders: AdminOrderRow[] }>(), find = async (q: string) => setFound({ q, orders: (await api.adminOrders(q)).orders });
  // The address remembers the search, so coming back from an order shows the same list.
  useEffect(() => { const q = new URLSearchParams(location.search).get("q") ?? ""; setF(q); run(() => find(q)); }, []);
  return <><h1>Orders</h1><p className="lead">Search by order code or number, UPI reference, startup name, or the customer’s email or phone.</p>
    <form className="find" onSubmit={(e) => { e.preventDefault(); const q = f.trim(); history.replaceState(null, "", q ? `?q=${encodeURIComponent(q)}` : location.pathname); run(() => find(q)); }}><input aria-label="Find an order" type="search" minLength={3} maxLength={120} placeholder="K7M2QX" value={f} onChange={(e) => setF(e.target.value)} /><button className="btn" disabled={busy}>Find</button></form>
    {!found ? <p aria-busy>Loading…</p> : <><h2>{found.q ? "Found" : "Latest"}</h2>{found.orders.length ? <ul className="rows">{found.orders.map((o) => { const [kind, text] = orderState(o); return <li key={o.id}><div><b><Link href={`/orders/${o.id}`}>{o.brandName}{o.ref && `, ${o.ref}`}{o.amountPaise !== null && `, ${inr(o.amountPaise)}`}</Link></b><span>{o.atStall ? "At a stall" : "Online or by chat"}, {when(o.at)}{o.who ? `, by ${o.who}` : ", not signed in"}</span></div><Tag kind={kind}>{text}</Tag></li>; })}</ul> : <p>{found.q ? "No order matches that. Check the code with the customer." : "No orders yet."}</p>}</>}</>;
}
