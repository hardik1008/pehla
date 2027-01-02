import { offerTerms, type Offer } from "@cashvapas/shared";
import { View } from "react-native";
import { Fact } from "./screen";
/** What decides the cashback, in front of the button and never after it. */
export const Terms = ({ o, member, items }: { o: Offer; member: boolean; items?: string[] }) => o.brand.reward === "none" ? null : <View>{offerTerms(o, { member, partner: o.brand.partner, reward: o.brand.reward, items }).map(([k, v]) => <Fact key={k} k={k} v={v} />)}</View>;
