import type { Metadata } from "next";
import Link from "next/link";
import { Company, Draft } from "@/components/company";
export const dynamic = "force-dynamic"; // company details come from the running server
export const metadata: Metadata = { title: "Privacy" };
export default function Privacy() {
  return <section className="band"><div className="column prose"><h1>Privacy</h1><Draft />
    <h2>What we keep</h2><ul><li>Your email or phone number, so you can sign in.</li><li>The campus you pick on the home page. It stays in your browser.</li><li>The stores you visit from Cashvapas, and the orders those stores report: an order number, an amount and a date.</li><li>Orders you make by scanning a startup’s code: the place, your bill, whether you paid by cash or UPI, and a UPI reference if you add one. The seller sees these, but not your name or contact details.</li><li>Your cashback, withdrawals and the UPI ID you send them to.</li><li>The devices you’re signed in on, so you can see and remove them.</li><li>Messages you send our team, and our answers.</li></ul><p>We delete visits that led to no order, and old updates, after 13 months.</p>
    <h2>What startups see</h2><p>They see that a customer ordered, the amount, and a customer number. They never see your name, email or phone number from us.</p>
    <h2>Who else handles it</h2><p>Razorpay sends withdrawals and takes startups’ payments. For a withdrawal it gets your UPI ID, the amount and an account number that isn’t your name.</p><p>When you go to a bigger store, its affiliate network gets a random visit number from us, so it can report your order. It gets no name or contact details from us. Where a store gives nothing back, we don’t record who visited.</p><h2>What we don’t do</h2><ul><li>We don’t sell your details.</li><li>We don’t track you on other websites.</li><li>We don’t keep the delivery or contact details that stores include in their messages to us.</li></ul>
    <h2>Messages</h2><p>We send WhatsApp updates only if you turn them on. Reply STOP or use <Link href="/account">your account</Link> to end them.</p>
    <h2>Your choices</h2><p>You can download everything we hold about you from <Link href="/account">your account</Link>.</p><p>You can <Link href="/delete-account">delete your account</Link> at any time. We then keep only payment records that the law requires, without your identity.</p><Company /></div></section>;
}
