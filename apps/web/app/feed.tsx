"use client";
import type { Offer, Page } from "@pehla/shared";
import Link from "next/link";
import { useState } from "react";
import { OfferCard } from "@/components/ui";
import { api } from "@pehla/web-ui/api";
export function Feed({ first, q, category, sort }: { first: Page<Offer>; q?: string; category?: string; sort?: string }) {
  const [items, setItems] = useState(first.items), [next, setNext] = useState(first.next), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function more() {
    setBusy(true); setError("");
    try { const p = await api.offers({ q, category, sort, cursor: next! }); setItems((i) => [...i, ...p.items.filter((n) => !i.some((o) => o.id === n.id))]); setNext(p.next); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  if (!items.length) return <div className="empty"><p>Nothing here yet. Try another category, or be the first to list something.</p><Link className="btn" href="/">See everything</Link></div>;
  return <><div className="grid">{items.map((o, i) => <OfferCard key={o.id} offer={o} eager={i < 4} />)}</div>
    {error && <p role="alert" className="error">{error}</p>}{next && <button className="btn more" onClick={more} disabled={busy}>{busy ? "Loading…" : "Show more"}</button>}</>;
}
