import { inr, pct, type Offer } from "@cashvapas/shared";
/** What decides the cashback, in front of the button and never after it. */
export const Terms = ({ o, member }: { o: Offer; member: boolean }) => o.brand.reward === "none" ? null : <dl>{!member && o.memberBps > o.publicBps && <div><dt>With a campus email</dt><dd>{pct(o.memberBps)} back</dd></div>}
  <div><dt>Unlocks after</dt><dd>{o.brand.partner ? `The store confirms, at least ${o.holdDays} days` : o.holdDays ? `${o.holdDays} days, if you don’t return it` : "The seller confirms"}</dd></div><div><dt>Counts on the first</dt><dd>{inr(o.orderCapPaise)} of each order</dd></div>
  {o.coupon && <div><dt>Code</dt><dd>{o.coupon}</dd></div>}{o.endsAt && <div><dt>Ends</dt><dd>{new Date(o.endsAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" })}</dd></div>}</dl>;
