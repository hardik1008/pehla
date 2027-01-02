import { inr } from "./money";
import type { MyOrder, MyPlaceOrder } from "./types";
const day = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
/** Where an order stands, in one line. What the customer told us is never shown as paid. */
export function standing(o: MyPlaceOrder): { line: string; tone: "good" | "wait" | "" } {
  if (o.payment === "checking") return { line: o.report === "open" ? `We’ve asked ${o.brandName}` : "Our team is checking", tone: "wait" };
  if (o.can.agree) return { line: `${o.brandName} says it was ${inr(o.offeredPaise!)}`, tone: "wait" };
  if (o.status === "waiting") return { line: o.payment === "claimed" ? "You said you paid. Waiting for the seller" : "Waiting for the seller", tone: "wait" };
  if (o.can.hand) return { line: o.handover === "part" ? "Paid. Some of it is still to come" : "Paid. Waiting for the handover", tone: "wait" };
  if (o.status === "accepted") return { pending: { line: `${inr(o.cashback.paise)} is on its way`, tone: "good" as const }, confirmed: { line: `${inr(o.cashback.paise)} is ready to withdraw`, tone: "good" as const }, reversed: { line: "Order returned", tone: "" as const }, none: { line: "Confirmed", tone: "good" as const } }[o.cashback.status];
  return { line: { declined: "Not confirmed", cancelled: "You cancelled this", expired: "Nobody confirmed it in time" }[o.status], tone: "" };
}
/** Four separate facts. None of them is worked out from another. */
export const orderFacts = (o: MyPlaceOrder): [string, string][] => [
  ["Order", { waiting: "Waiting for the seller", accepted: "Confirmed by the seller", declined: "Not confirmed", cancelled: "Cancelled", expired: "Nobody confirmed it in time" }[o.status]],
  ["Payment", { none: "Not confirmed", claimed: "You said you paid", received: o.refundedPaise > 0 ? `Received, ${inr(o.refundedPaise)} given back` : "Received by the seller", checking: "Being checked", returned: "Given back" }[o.payment]],
  ["Handover", { none: "Not yet", part: "Partly handed over", done: "Handed over", returned: "Returned" }[o.handover]],
  ["Cashback", { none: "None yet", pending: `${inr(o.cashback.paise)} on its way`, confirmed: `${inr(o.cashback.paise)} ready`, reversed: "Cancelled" }[o.cashback.status]]];
/** What to say under the heading, in order. Empty when the heading says it all. */
export function orderNotes(o: MyPlaceOrder): { said: string; lines: string[]; report: { ask: string; why: string; yes: string } } {
  const said = o.payment === "claimed" ? `You said you paid ${o.method === "cash" ? "in cash" : "by UPI"}${o.paymentRef ? `, reference ${o.paymentRef}` : ""}.` : "", checking = o.payment === "checking", lines: string[] = [], money = o.status === "accepted" && o.cashback.status !== "reversed";
  if (o.status === "expired" && !checking && !o.can.agree) lines.push(`${said} ${o.brandName} can still confirm for 7 days after you ordered. If you didn’t buy anything, you don’t need to do anything.`.trim());
  if (o.status === "declined" && !checking) lines.push(`${o.reason ? `The answer was: “${o.reason}”` : `${o.brandName} didn’t confirm your payment.`} ${o.can.report ? "If you did pay, ask us to check." : "Our team has looked at it, so this is final."}`);
  if (checking) lines.push(`${o.report === "open" ? `${o.brandName} has 72 hours to answer. If they don’t, our team decides.` : "We’re asking you and the seller if we need more. We’ll tell you in Updates when it’s decided."} You don’t need to do anything.`);
  if (money && !checking) lines.push(`${o.cashback.status === "pending" ? `${o.brandName} confirmed they have your money. ${o.can.hand ? `Your cashback unlocks after you have your order, and not before ${day(o.cashback.unlocksAt!)}.` : `Your cashback unlocks on ${day(o.cashback.unlocksAt!)}.`}` : "It’s in your wallet."}${o.refundedPaise > 0 ? ` They gave ${inr(o.refundedPaise)} back, so your cashback changed.` : ""}`);
  if (o.cashback.status === "reversed" && !checking) lines.push(`${o.brandName} marked this as returned, so the cashback was taken back. If you didn’t return it, find this order in your wallet and ask us to check.`);
  return { said, lines, report: o.report === "declined" || o.status === "declined" || o.offeredPaise !== null ? { ask: "Ask our team to check", why: "Our team looks at what you and the seller say, then decides. Their answer is final.", yes: "Ask them" } : { ask: `I paid, but ${o.brandName} didn’t confirm`, why: `We ask ${o.brandName} first. If they don’t answer within 72 hours, our team decides.`, yes: "Yes, I paid" } };
}
/** One line for any kind of order, in the list of all of them. */
export function orderLine(o: MyOrder): { line: string; tone: "good" | "wait" | "" } {
  if (o.checking) return { line: "Being checked", tone: "wait" };
  if (o.reward === "reversed") return { line: "Returned", tone: "" };
  if (o.reward === "confirmed") return { line: "Cashback ready", tone: "good" };
  if (o.reward === "pending") return o.handover === "none" || o.handover === "part" ? { line: "Paid, waiting for the handover", tone: "wait" } : { line: "Cashback on its way", tone: "good" };
  return o.order === "waiting" ? { line: "Waiting for the seller", tone: "wait" } : { line: ({ declined: "Not confirmed", cancelled: "You cancelled this", expired: "Not confirmed in time" } as Record<string, string>)[o.order] ?? "Confirmed", tone: "" };
}
