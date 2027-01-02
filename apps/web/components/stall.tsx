"use client";
import { inr, standing, type MyPlaceOrder } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useRequireUser } from "@cashvapas/web-ui/user";
import Link from "next/link";
import { useEffect, useState } from "react";
export const day = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
export const StallRows = ({ orders }: { orders: MyPlaceOrder[] }) => <ul className="rows stallrows">{orders.map((o) => <li key={o.id}><Link href={`/orders/${o.id}`}><span className="who"><b>{o.brandName}</b>{o.place}, {day(o.createdAt)}</span><span className={standing(o).tone}><b>{inr(o.amountPaise)}</b>{standing(o).line}</span></Link></li>)}</ul>;
/** Only what may still need something from them. Everything else is on the list of its own. */
export const stillOpen = (o: MyPlaceOrder) => o.status === "waiting" || o.payment === "checking" || ((o.status === "declined" || o.status === "expired") && o.can.report && Date.now() - Date.parse(o.createdAt) < 7 * 86_400_000);
export function StallOrders() {
  const user = useRequireUser(), [list, setList] = useState<MyPlaceOrder[]>(), [error, setError] = useState(""), [again, setAgain] = useState(0);
  useEffect(() => { if (user) api.myPlaceOrders().then((r) => { setList(r.orders); setError(""); }, (e) => setError(e.message)); }, [user, again]);
  return <section className="band"><div className="stall"><h1>Stall orders</h1>{error ? <><p role="alert" className="error">{error}</p><button className="btn" onClick={() => setAgain(again + 1)}>Try again</button></> : !list ? <p aria-busy>Loading your orders…</p>
    : list.length ? <StallRows orders={list} /> : <div className="empty"><p>When you scan a startup’s QR code and enter your bill, the order shows up here.</p><Link href="/" className="btn">See what’s selling</Link></div>}</div></section>;
}
