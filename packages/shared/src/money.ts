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
export const GIFT_CARDS = ["Flipkart", "Amazon Pay"] as const;
export const GIFT_STEP = 100_00;

export type Terms = { reward?: Reward; userBps: number; sharerBps: number; platformBps: number; orderCapPaise: number };

/** Splits one order. The brand pays exactly the sum of the three parts. */
export function splitOrder(amountPaise: number, t: Terms) {
  const base = Math.min(amountPaise, t.orderCapPaise);
  // Only whole points are given.
  const cashback = t.reward === "points" ? Math.floor(share(base, t.userBps) / 100) * 100 : share(base, t.userBps);
  const sharer = share(base, t.sharerBps);
  const platform = share(base, t.platformBps);
  return { cashback, sharer, platform, cost: cashback + sharer + platform };
}

/** Amazon doesn't let its partners give anything for buying, use its links in an app, or show prices it didn't send them. */
export const isAmazon = (hostOrUrl: string) => /^(?:https?:\/\/)?(?:[\w-]+\.)*(?:amazon\.[a-z.]{2,6}|amzn\.\w+)(?=[/:?#]|$)/i.test(hostOrUrl);
export const AMAZON_NOTICE = "As an Amazon Associate I earn from qualifying purchases.";
