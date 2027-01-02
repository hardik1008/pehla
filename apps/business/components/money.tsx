"use client";
import { inr } from "@cashvapas/shared";
import { Funds } from "./funds";
import Link from "next/link";
import { useBusiness } from "./shell";
import { TakeOut } from "./takeout";
export function Money() {
  const { s, reload } = useBusiness(), b = s.brand, live = s.offers.filter((o) => o.status === "live");
  return <><div className="head"><h1>Money</h1></div>
    <section className="panel"><h2>Funds left</h2><p className="sum">{inr(b.fundsPaise)}</p><p className={b.fundsPaise <= 0 && b.status === "approved" ? "error" : "soft"}>{b.fundsPaise < 0 ? "Recent orders used more than you had. New orders can’t unlock their cashback until you add money." : b.fundsPaise === 0 ? "Your offers stay hidden until you add money." : "This pays your customers’ cashback and our fee."}</p></section>
    <section className="panel"><Funds s={s} reload={reload} /></section>
    <section className="panel"><TakeOut reload={reload} /></section>
    <section className="panel"><h2>Monthly statement</h2><p>Every rupee that came in or went out, month by month.</p><Link className="btn small ghost" href="/money/statement">See statements</Link></section>
    <section className="panel"><h2>What an order costs you</h2><p>You pay only when someone buys: the cashback in your offer, a reward for whoever shared it if you set one, and our {s.pricing.feeBps / 100}% fee. {live.length > 0 && "If the order is returned in time, it costs you nothing."}</p><p>The exact cost is next to each order.</p></section></>;
}
