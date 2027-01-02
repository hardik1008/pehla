"use client";
import { inr, orderLine, worth, type MyOrder } from "@cashvapas/shared";
import { day } from "@/components/stall";
import { api } from "@cashvapas/web-ui/api";
import { useRequireUser } from "@cashvapas/web-ui/user";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
const HOW = { website: "On their website", store: "At a big store", chat: "In a chat", stall: "Scanned at a stall", assisted: "Started by the seller" } as const;
/** Every purchase, whichever way it was made, with what's true about it right now. */
export function AllOrders() {
  const user = useRequireUser(), [list, setList] = useState<MyOrder[]>(), [next, setNext] = useState<number | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const load = useCallback(async (page: number) => { setBusy(true); setError(""); try { const r = await api.myOrders(page); setList((l) => page ? [...(l ?? []), ...r.orders.filter((o) => !l?.some((x) => x.id === o.id))] : r.orders); setNext(r.next); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }, []);
  useEffect(() => { if (user) load(0); }, [user?.id, load]);
  return <section className="band"><div className="stall wide"><h1>Your orders</h1>{error && <><p role="alert" className="error">{error}</p>{!list && <button className="btn" onClick={() => load(0)}>Try again</button>}</>}
    {!list ? !error && <p aria-busy>Loading your orders…</p> : list.length ? <><ul className="rows stallrows">{list.map((o) => { const at = orderLine(o), row = <><span className="who"><b>{o.brandName}</b>{HOW[o.channel]}, {day(o.at)}{o.refundedPaise > 0 && o.order !== "returned" && `. ${inr(o.refundedPaise)} given back`}</span><span className={at.tone}><b>{inr(o.amountPaise)}</b>{at.line}{o.reward !== "none" && o.reward !== "reversed" && ` (${worth(o.cashbackPaise, o.rewardKind)})`}</span></>; return <li key={o.id}>{<Link href={o.stallId ? `/orders/${o.stallId}` : "/wallet"}>{row}</Link>}</li>; })}</ul>{next !== null && <button className="btn ghost" disabled={busy} onClick={() => load(next)}>{busy ? "Loading…" : "Show older orders"}</button>}<p className="soft">Did you buy something that isn’t here? <Link href="/wallet">Report a missing order</Link>.</p></>
      : <div className="empty"><p>You haven’t ordered anything yet. What you buy through an offer, a chat or a stall’s QR code shows up here.</p><Link href="/explore" className="btn">Explore startups</Link></div>}</div></section>;
}
