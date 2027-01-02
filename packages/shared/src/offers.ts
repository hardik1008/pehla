import { inr, pct, splitOrder, worth, type Reward } from "./money";
import { DAYS, type BillGood, type Hours } from "./types";
type Offer = { publicBps: number; memberBps: number; orderCapPaise: number; holdDays: number; minOrderPaise: number; flatPaise: number | null; productIds: string[] };
/** What someone would get on a bill of this size. The server works it out again. */
export const wouldGet = (o: Offer, paise: number, member: boolean, reward: Reward = "cash") =>
  splitOrder(paise, { reward, userBps: member ? o.memberBps : o.publicBps, sharerBps: 0, platformBps: 0, orderCapPaise: o.orderCapPaise, minOrderPaise: o.minOrderPaise, flatPaise: o.flatPaise }).cashback;
const days = (n: number) => (n === 1 ? "1 day" : `${n} days`), date = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" });
/** Everything that decides the cashback, as a name and a value. Every screen uses this one list, so they can't say different things. */
export function offerTerms(o: Offer & { coupon?: string | null; startsAt?: string | null; endsAt?: string | null }, x: { member?: boolean; partner?: boolean; stall?: boolean; reward?: Reward; items?: string[] } = {}): [name: string, value: string][] {
  const reward = x.reward ?? "cash";
  return [
    ...(!x.member && !o.flatPaise && o.memberBps > o.publicBps ? [["With a campus email", `${pct(o.memberBps)} back`] as [string, string]] : []),
    ...(o.minOrderPaise > 0 ? [["Smallest bill", `${inr(o.minOrderPaise)}. Less than that earns nothing`] as [string, string]] : []),
    ...(o.productIds.length ? [["Counts on", x.items?.length ? x.items.join(", ") : o.productIds.length === 1 ? "One item only" : `${o.productIds.length} items only`] as [string, string]] : []),
    [x.stall ? "Unlocks" : "Unlocks after", x.partner ? `The store confirms, at least ${o.holdDays} days` : x.stall ? `${days(Math.max(1, o.holdDays))} after the seller confirms` : o.holdDays ? `${days(o.holdDays)}, if you don’t return it` : "The seller confirms"],
    o.flatPaise ? ["Most you can get", `${worth(o.flatPaise, reward)} on each order`] : ["Counts on the first", `${inr(o.orderCapPaise)} of each order`],
    ...(x.partner ? [] : [["Other offers", "One offer counts on each order. A drop’s rate replaces it"] as [string, string]]),
    ...(o.coupon ? [["Code", o.coupon] as [string, string]] : []),
    ...(o.startsAt && Date.parse(o.startsAt) > Date.now() ? [["Starts", date(o.startsAt)] as [string, string]] : []),
    ...(o.endsAt ? [["Ends", date(o.endsAt)] as [string, string]] : [])];
}
/** How many of each item, and what it comes to. */
export type Basket = Record<string, number>;
export const basketTotal = (b: Basket, goods: BillGood[]) => goods.reduce((n, g) => n + g.pricePaise * (b[g.id] ?? 0), 0);
export const basketItems = (b: Basket) => Object.entries(b).filter(([, n]) => n > 0).map(([productId, qty]) => ({ productId, qty }));
const clock = (t: string) => { const [h, m] = t.split(":").map(Number) as [number, number]; return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`; };
/** Opening hours with the same days joined: "Monday to Friday", "9 am to 6 pm". */
export function hoursLines(hours: Hours): [days: string, times: string][] {
  const said = hours.map((d) => (d ? `${clock(d[0])} to ${clock(d[1])}` : "Closed")), out: [string, string][] = [];
  for (let i = 0; i < 7; ) { let j = i; while (j < 6 && said[j + 1] === said[i]) j++; out.push([i === 0 && j === 6 ? "Every day" : i === j ? DAYS[i]! : `${DAYS[i]} to ${DAYS[j]}`, said[i]!]); i = j + 1; }
  return out;
}
