import { inr, pct, type Offer } from "@cashvapas/shared";
import { View } from "react-native";
import { Fact } from "./screen";
/** What decides the cashback, in front of the button and never after it. */
export const Terms = ({ o, member }: { o: Offer; member: boolean }) => o.brand.reward === "none" ? null : <View>{!member && o.memberBps > o.publicBps && <Fact k="With a campus email" v={`${pct(o.memberBps)} back`} />}
  <Fact k="Unlocks after" v={o.brand.partner ? `The store confirms, at least ${o.holdDays} days` : o.holdDays ? `${o.holdDays} days, if you don’t return it` : "The seller confirms"} /><Fact k="Counts on the first" v={`${inr(o.orderCapPaise)} of each order`} />
  {!!o.coupon && <Fact k="Code" v={o.coupon} />}{!!o.endsAt && <Fact k="Ends" v={new Date(o.endsAt).toLocaleDateString("en-IN", { day: "numeric", month: "long" })} />}</View>;
