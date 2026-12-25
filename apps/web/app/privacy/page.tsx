import type { Metadata } from "next";
import Link from "next/link";
export const metadata: Metadata = { title: "Privacy" };
export default function Privacy() {
  return <section className="band"><div className="column prose"><h1>Privacy</h1><p className="note">This is a draft. A lawyer needs to review it before launch.</p>
    <h2>What we keep</h2><ul><li>Your email or phone number, so you can sign in.</li><li>The stores you visit from Pehla, and the orders those stores report: an order number, an amount and a date.</li><li>Your cashback, withdrawals and the UPI ID you send them to.</li><li>The devices you’re signed in on, so you can see and remove them.</li></ul>
    <h2>What startups see</h2><p>They see that a customer ordered, the amount, and a customer number. They never see your name, email or phone number from us.</p>
    <h2>What we don’t do</h2><ul><li>We don’t sell your details.</li><li>We don’t track you on other websites.</li><li>We don’t keep the delivery or contact details that stores include in their messages to us.</li></ul>
    <h2>Messages</h2><p>We send WhatsApp updates only if you turn them on. Reply STOP or use <Link href="/account">your account</Link> to end them.</p>
    <h2>Your choices</h2><p>You can <Link href="/delete-account">delete your account</Link> at any time. We then keep only payment records that the law requires, without your identity.</p></div></section>;
}
