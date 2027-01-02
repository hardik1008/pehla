"use client";
import { inr, standing, type MyPlaceOrder } from "@cashvapas/shared";
import Link from "next/link";
export const day = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
export const StallRows = ({ orders }: { orders: MyPlaceOrder[] }) => <ul className="rows stallrows">{orders.map((o) => <li key={o.id}><Link href={`/orders/${o.id}`}><span className="who"><b>{o.brandName}</b>{o.place}, {day(o.createdAt)}</span><span className={standing(o).tone}><b>{inr(o.amountPaise)}</b>{standing(o).line}</span></Link></li>)}</ul>;
/** Only what may still need something from them. Everything else is on the list of its own. */
export const stillOpen = (o: MyPlaceOrder) => o.status === "waiting" || o.payment === "checking" || ((o.status === "declined" || o.status === "expired") && o.can.report && Date.now() - Date.parse(o.createdAt) < 7 * 86_400_000);
