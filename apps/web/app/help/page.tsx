import type { Metadata } from "next";
import Link from "next/link";
import { Company } from "@/components/company";
export const dynamic = "force-dynamic"; // company details come from the running server
export const metadata: Metadata = { title: "Help" };
const SUPPORT = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "hello@example.com";
export default function Help() {
  return <section className="band"><div className="column prose"><h1>Help</h1>
    <h2>How cashback works</h2><p>Open a startup on Cashvapas and tap through to its store. That visit is how we know it was you. When you buy, the store tells us, and your cashback appears in your <Link href="/wallet">wallet</Link>. It unlocks when the return window closes, usually after 7 to 14 days. Then you can send it to your UPI.</p>
    <h2>My order isn’t showing</h2><p>Give it a day. If it still isn’t there, open your wallet, find the store under “Is an order missing?” and enter your order number and what you paid. You have 30 days from your visit.</p><p>The startup has 72 hours to answer. If it doesn’t, we approve the cashback ourselves. If it says no, you’ll see why, and you can ask our team to check.</p>
    <h2>What stops an order from counting</h2><ul><li>Opening the store in another browser or app after leaving Cashvapas.</li><li>Going through another cashback or coupon site before you pay.</li><li>Delivery charges. Cashback is worked out on the products only.</li><li>Cancelling or returning the order. If you return part of it, you keep cashback on the rest.</li></ul>
    <h2>Startups that sell on Instagram or WhatsApp</h2><p>We show you a six-letter code. Give it to the seller in your chat. After you pay, open your wallet, find the seller under “Bought in a chat?” and enter what you paid. A UPI reference helps them find your payment.</p><p>The seller has 72 hours to say yes or no. If they don’t answer, we approve it. If they say no, you can ask our team to check.</p>
    <h2>Withdrawing</h2><p>You can withdraw from ₹100. It’s real money. We ask you to confirm it’s you first. Most arrive within minutes. A large or unusual one may wait up to a day while a person checks it.</p>
    <h2>Big stores</h2><p>For stores like Ajio or Flipkart, we earn a commission when you buy through us and share it with you. The store’s page says whether you get cash, points or nothing, because each store sets its own rules.</p><p>They take longer than startups. An order can take a few days to show up and two months or more to unlock, because the store has to confirm it and pay us first. If one is missing after three days, report it in your wallet and our team will check.</p><h2>Points</h2><p>Some stores let us give points but not cash. One point is worth one rupee on a gift card. Swap them in your wallet, 100 points at a time. A person gets the card for you, so allow a day or two.</p>
    <h2>Your customer number</h2><p>The first person to buy from a startup through Cashvapas is customer 1. Numbers are given in order and never change. If you return your only order, the label leaves your collection, and comes back with the same number if you buy again.</p>
    <h2>Talk to us</h2><p>Write to <a href={`mailto:${SUPPORT}`}>{SUPPORT}</a>.</p><Company /></div></section>;
}
