/** All money is integer paise. All rates are integer basis points (100 = 1%). */
export const inr = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(paise / 100);

export const pct = (bps: number) => `${Number((bps / 100).toFixed(2))}%`;

export const share = (paise: number, bps: number) => Math.floor((paise * bps) / 10_000);

export type Terms = { userBps: number; sharerBps: number; platformBps: number; orderCapPaise: number };

/** Splits one order. The brand pays exactly the sum of the three parts. */
export function splitOrder(amountPaise: number, t: Terms) {
  const base = Math.min(amountPaise, t.orderCapPaise);
  const cashback = share(base, t.userBps);
  const sharer = share(base, t.sharerBps);
  const platform = share(base, t.platformBps);
  return { cashback, sharer, platform, cost: cashback + sharer + platform };
}
