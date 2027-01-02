"use client";
import { AskUs, Conversations } from "@cashvapas/web-ui/support";
import { useState } from "react";
import { SITE, useBusiness } from "./shell";
const MAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "hello@example.com";
export function Help() {
  const { s, link } = useBusiness(), [n, setN] = useState(0), manual = link?.method === "manual", QA: [string, string][] = [
    ["How does an order reach me?", manual ? "A shopper opens your page on Cashvapas and gets a six-letter code. They send it or show it to you and pay you directly. You enter the code and the amount under New sale." : "A shopper goes from your page on Cashvapas to your store and buys there. Your store then tells us about the order."],
    ["Who gets the customer’s money?", "You do. Shoppers pay you directly. We only move the cashback, from the funds you add."],
    ["What does it cost?", `The cashback you choose, a sharing reward if you set one, and our ${s.pricing.feeBps / 100}% fee. You pay nothing when there is no order.`],
    ["Why can’t shoppers see me?", "Four things have to be true: our team has approved you, your way of taking orders has passed its test, an offer is live, and you have funds. Your dashboard says which one is missing."],
    ["A customer says an order is missing", "You see it under Orders and have 72 hours to answer. If you don’t, our team decides, and it counts against you."],
    ["How do QR codes work?", "Make one for each place you sell, under QR codes. A customer scans it, enters their bill and pays you directly. Check that the money came, then confirm it under Orders. Nothing counts until you do."],
    ["Can someone help me enter sales?", "Yes. Add them under Team. They can enter sales, look up orders and mark returns, and you can see what each person entered."],
    ["What if something is returned?", manual ? "Mark it as returned under Orders before the return window ends. The order then costs you nothing." : "Cancel or refund it in your store. Your store tells us, and we take the cashback back if the return window is still open."],
    ["What do you tell me about my customers?", "A customer number, the amount and the date. We don’t share names, emails or phone numbers."]];
  return <><div className="head"><h1>Help</h1></div><section className="panel"><div className="faq">{QA.map(([q, a]) => <div key={q}><h2>{q}</h2><p>{a}</p></div>)}</div></section>
    <section className="panel"><h2>Still stuck? Write to us</h2><p>A person on our team reads every message. Add the order number if it’s about one.</p><AskUs key={n} topic="selling" done={() => setN(n + 1)} />{n > 0 && <p role="status" className="note">We have your message. We’ll tell you when we’ve answered.</p>}<p className="soft">Or email <a href={`mailto:${MAIL}`}>{MAIL}</a>.</p>{link?.method === "api" && <p><a href={`${SITE}/connect-guide`} target="_blank" rel="noopener">Guide for developers</a></p>}</section><section className="panel"><h2>Your messages</h2><Conversations version={n} /></section></>;
}
