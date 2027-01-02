export const day = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
export const when = (s: string) => new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
export const Tag = ({ kind, children }: { kind: "good" | "bad" | "wait"; children: React.ReactNode }) => <span className={`tag ${kind}`} style={{ display: "inline-block" }}>{children}</span>;
export const storeState = (b: { status: string; connection: string | null; fundsPaise: number; creditPaise: number }): ["good" | "bad" | "wait", string] =>
  b.status === "suspended" ? ["bad", "Suspended"] : b.connection === "failing" ? ["bad", "Hidden, store has a problem"] : b.status === "review" ? ["wait", "Waiting for review"] : b.status === "changes" ? ["wait", "Asked for changes"] : b.status === "rejected" ? ["bad", "Not listed"] : b.connection !== "live" ? ["wait", "Not connected yet"] : b.fundsPaise + b.creditPaise <= 0 ? ["bad", "Out of funds"] : ["good", "Selling"];
/** One word for where an order stands. A customer's report comes first, then the sale, then the bill at the stall. */
export const orderState = (o: { sale: string | null; stall: string | null; report: string | null }): ["good" | "bad" | "wait", string] =>
  o.report === "open" ? ["wait", "Reported, startup to answer"] : o.report === "escalated" ? ["bad", "We have to decide"] : o.sale === "pending" ? ["wait", "Cashback waiting"] : o.sale === "confirmed" ? ["good", "Cashback released"] : o.sale === "reversed" ? ["bad", "Returned"]
  : o.stall === "waiting" ? ["wait", "Bill waiting for the seller"] : o.stall === "declined" ? ["bad", "Seller said no"] : o.stall === "cancelled" ? ["bad", "Cancelled"] : o.stall === "expired" ? ["bad", "Never confirmed"] : o.report ? ["bad", "Report declined"] : ["wait", "No order yet"];
/** Shops live on the public site, not on this one. */
export const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
