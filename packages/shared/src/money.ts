/** All money is integer paise. All rates are integer basis points (100 = 1%). */
export const inr = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(paise / 100);

export const pct = (bps: number) => `${Number((bps / 100).toFixed(2))}%`;

export const share = (paise: number, bps: number) => Math.floor((paise * bps) / 10_000);

/** What a store lets us give its shoppers. */
export type Reward = "cash" | "points" | "none";
/** A point is worth a rupee on a gift card, and is kept in paise like everything else. */
export const points = (paise: number) => `${Math.floor(paise / 100).toLocaleString("en-IN")} ${Math.floor(paise / 100) === 1 ? "point" : "points"}`;
export const worth = (paise: number, r: Reward) => (r === "points" ? points(paise) : inr(paise));
/** "5% back", or what this store gives instead. */
export const back = (bps: number, r: Reward) => (r === "none" ? "No cashback" : `${pct(bps)} back${r === "points" ? " in points" : ""}`);
/** What an offer gives, in a few words: "12% back" or "₹50 back". */
export const gives = (o: { publicBps: number; memberBps: number; flatPaise: number | null }, r: Reward, member = false) => o.flatPaise && r !== "none" ? `${worth(o.flatPaise, r)} back` : back(member ? o.memberBps : o.publicBps, r);
/** The smallest percentage that covers a fixed reward on the smallest bill. */
export const bpsForFlat = (flatPaise: number, minOrderPaise: number) => Math.max(100, Math.ceil((flatPaise * 10_000) / minOrderPaise));
export const GIFT_CARDS = ["Flipkart", "Amazon Pay"] as const;
export const GIFT_STEP = 100_00;

export type Terms = { reward?: Reward; userBps: number; sharerBps: number; platformBps: number; orderCapPaise: number; /** Nothing comes back on a smaller bill. */ minOrderPaise?: number; /** A fixed reward instead of a percentage. */ flatPaise?: number | null };

/** Splits one order. The brand pays exactly the sum of the three parts. */
export function splitOrder(amountPaise: number, t: Terms) {
  const base = Math.min(amountPaise, t.orderCapPaise), enough = amountPaise >= (t.minOrderPaise ?? 0);
  // A fixed reward is never more than its percentage, which is what gets set aside. Someone who earns nothing (0%) gets no fixed reward either.
  const earned = !enough ? 0 : t.flatPaise ? Math.min(t.flatPaise, share(base, t.userBps)) : share(base, t.userBps);
  // Only whole points are given.
  const cashback = t.reward === "points" ? Math.floor(earned / 100) * 100 : earned;
  const sharer = enough ? share(base, t.sharerBps) : 0;
  const platform = share(base, t.platformBps);
  return { cashback, sharer, platform, cost: cashback + sharer + platform };
}

/** Amazon doesn't let its partners give anything for buying, use its links in an app, or show prices it didn't send them. */
export const isAmazon = (hostOrUrl: string) => /^(?:https?:\/\/)?(?:[\w-]+\.)*(?:amazon\.[a-z.]{2,6}|amzn\.\w+)(?=[/:?#]|$)/i.test(hostOrUrl);
export const AMAZON_NOTICE = "As an Amazon Associate I earn from qualifying purchases.";
