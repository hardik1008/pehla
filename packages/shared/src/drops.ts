import type { Drop, MyDrops } from "./types";
export type DropState = "upcoming" | "live" | "held" | "ordered" | "sold_out" | "ended";
/** `now` must be server time, so a wrong phone clock can't open a drop early. */
export function dropState(d: Drop, now: number, mine?: MyDrops): DropState {
  const claim = mine?.claims.find((c) => c.dropId === d.id);
  if (claim?.status === "ordered") return "ordered";
  if (claim && Date.parse(claim.expiresAt) > now) return "held";
  if (Date.parse(d.endsAt) <= now) return "ended";
  if (Date.parse(d.startsAt) > now) return "upcoming";
  return d.left > 0 ? "live" : "sold_out";
}
export function countdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), two = (n: number) => String(n).padStart(2, "0");
  if (h >= 48) return `${Math.floor(h / 24)} days`;
  return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}
