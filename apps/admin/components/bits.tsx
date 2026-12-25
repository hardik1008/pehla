export const day = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
export const when = (s: string) => new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
export const Tag = ({ kind, children }: { kind: "good" | "bad" | "wait"; children: React.ReactNode }) => <span className={`tag ${kind}`} style={{ display: "inline-block" }}>{children}</span>;
export const storeState = (b: { status: string; connection: string | null; fundsPaise: number; creditPaise: number }): ["good" | "bad" | "wait", string] =>
  b.status === "suspended" ? ["bad", "Suspended"] : b.connection === "failing" ? ["bad", "Hidden, store has a problem"] : b.status === "review" ? ["wait", "Waiting for review"] : b.connection !== "live" ? ["wait", "Not connected yet"] : b.fundsPaise + b.creditPaise <= 0 ? ["bad", "Out of funds"] : ["good", "Selling"];
/** Shops live on the public site, not on this one. */
export const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
