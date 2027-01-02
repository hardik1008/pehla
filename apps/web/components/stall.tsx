"use client";
import { inr, type MyPlaceOrder } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useRequireUser } from "@cashvapas/web-ui/user";
import Link from "next/link";
import { useEffect, useState } from "react";
export const day = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
/** Where an order stands, in one line. What the customer told us is never shown as paid. */
export function standing(o: MyPlaceOrder): { line: string; tone: "good" | "wait" | "" } {
  if (o.payment === "checking") return { line: o.report === "open" ? `We’ve asked ${o.brandName}` : "Our team is checking", tone: "wait" };
  if (o.can.agree) return { line: `${o.brandName} says it was ${inr(o.offeredPaise!)}`, tone: "wait" };
  if (o.status === "waiting") return { line: o.payment === "claimed" ? "You said you paid. Waiting for the seller" : "Waiting for the seller", tone: "wait" };
  if (o.status === "accepted") return { pending: { line: `${inr(o.cashback.paise)} is on its way`, tone: "good" as const }, confirmed: { line: `${inr(o.cashback.paise)} is ready to withdraw`, tone: "good" as const }, reversed: { line: "Order returned", tone: "" as const }, none: { line: "Confirmed", tone: "good" as const } }[o.cashback.status];
  return { line: { declined: "Not confirmed", cancelled: "You cancelled this", expired: "Nobody confirmed it in time" }[o.status], tone: "" };
}
export const StallRows = ({ orders }: { orders: MyPlaceOrder[] }) => <ul className="rows stallrows">{orders.map((o) => <li key={o.id}><Link href={`/orders/${o.id}`}><span className="who"><b>{o.brandName}</b>{o.place}, {day(o.createdAt)}</span><span className={standing(o).tone}><b>{inr(o.amountPaise)}</b>{standing(o).line}</span></Link></li>)}</ul>;
/** Only what may still need something from them. Everything else is on the list of its own. */
export const stillOpen = (o: MyPlaceOrder) => o.status === "waiting" || o.payment === "checking" || ((o.status === "declined" || o.status === "expired") && o.can.report && Date.now() - Date.parse(o.createdAt) < 7 * 86_400_000);
export function StallOrders() {
  const user = useRequireUser(), [list, setList] = useState<MyPlaceOrder[]>(), [error, setError] = useState(""), [again, setAgain] = useState(0);
  useEffect(() => { if (user) api.myPlaceOrders().then((r) => { setList(r.orders); setError(""); }, (e) => setError(e.message)); }, [user, again]);
  return <section className="band"><div className="stall"><h1>Stall orders</h1>{error ? <><p role="alert" className="error">{error}</p><button className="btn" onClick={() => setAgain(again + 1)}>Try again</button></> : !list ? <p aria-busy>Loading your orders…</p>
    : list.length ? <StallRows orders={list} /> : <div className="empty"><p>When you scan a startup’s QR code and enter your bill, the order shows up here.</p><Link href="/" className="btn">See what’s selling</Link></div>}</div></section>;
}
