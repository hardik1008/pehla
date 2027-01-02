import type { Metadata } from "next";
import Link from "next/link";
import { Company, Draft } from "@/components/company";
export const dynamic = "force-dynamic"; // company details come from the running server
export const metadata: Metadata = { title: "Terms" };
export default function Terms() {
  return <section className="band"><div className="column prose"><h1>Terms</h1><Draft />
    <h2>Who sells to you</h2><p>You buy from the startup or store, not from Cashvapas. It handles delivery, returns and anything wrong with the product. We handle the cashback.</p>
    <h2>When you earn</h2><p>You earn when you buy through a visit from Cashvapas within 30 days, and the store reports it or we approve your missing order. Each offer says its rate, its limit and when it unlocks. The rate you saw when you visited is the rate you get.</p>
    <h2>When you don’t</h2><p>Cancelled and returned orders earn nothing. You can’t earn from your own startup or from your own sharing link. We take back cashback earned through fake orders or false reports, and may close the account.</p>
    <h2>Withdrawals</h2><p>You can withdraw unlocked cashback from ₹100 to a UPI ID you own. If a payment fails, the money returns to your wallet. We may check a withdrawal by hand first if something looks unusual.</p>
    <h2>Points</h2><p>Some stores give points and not cash. Points can be swapped for a gift card and can’t be withdrawn as money or moved to anyone else. The gift card’s own terms apply once you have it.</p>
    <h2>Big stores and links</h2><p>We earn a commission when you buy through our links to bigger stores. Cashback or points from them unlock only after the store confirms the order and pays us, which can take two months or more.</p>
    <h2>For startups</h2><p>You pay the cashback, any sharing reward and Cashvapas’s fee on each order, from money you add first. You must report every order and return truthfully. If you don’t answer a missing order within 72 hours, our team decides, and can approve it from your balance. You can take unused money back at any time, except money you added online in the last few days.</p><p>You can pay for a sponsored place at the top of the shop. It’s always marked “Sponsored” and isn’t refunded.</p>
    <h2>Privacy</h2><p>See our <Link href="/privacy">privacy page</Link>.</p><Company /></div></section>;
}
