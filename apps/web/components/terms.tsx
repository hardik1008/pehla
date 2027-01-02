import { offerTerms, type Offer } from "@cashvapas/shared";
/** What decides the cashback, in front of the button and never after it. */
export const Terms = ({ o, member, items }: { o: Offer; member: boolean; items?: string[] }) => o.brand.reward === "none" ? null : <dl>{offerTerms(o, { member, partner: o.brand.partner, reward: o.brand.reward, items }).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
