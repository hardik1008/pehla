"use client";
import type { Offer, Page } from "@cashvapas/shared";
import Link from "next/link";
import { useState } from "react";
import { OfferCard } from "@/components/ui";
import { api } from "@cashvapas/web-ui/api";
export function Feed({ first, q, category, sort, campus, kind }: { first: Page<Offer>; q?: string; category?: string; sort?: string; campus?: string; kind?: "startup" }) {
  const [items, setItems] = useState(first.items), [next, setNext] = useState(first.next), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function more() {
    setBusy(true); setError("");
    try { const p = await api.offers({ q, category, sort, campus, kind, cursor: next! }); setItems((i) => [...i, ...p.items.filter((n) => !i.some((o) => o.id === n.id))]); setNext(p.next); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  // Paid places come first and say so. The same offer isn't shown again below.
  const paid = first.sponsored ?? [], rest = items.filter((o) => !paid.some((p) => p.id === o.id));
  if (!items.length) return <div className="empty"><p>Nothing here yet. Try another category, or be the first to list something.</p><Link className="btn" href="/">See everything</Link></div>;
  return <><div className="grid">{paid.map((o) => <OfferCard key={o.id} offer={o} eager sponsored />)}{rest.map((o, i) => <OfferCard key={o.id} offer={o} eager={i + paid.length < 4} />)}</div>
    {error && <p role="alert" className="error">{error}</p>}{next && <button className="btn more" onClick={more} disabled={busy}>{busy ? "Loading…" : "Show more"}</button>}</>;
}
