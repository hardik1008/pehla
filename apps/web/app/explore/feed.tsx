"use client";
import type { Offer, Page } from "@cashvapas/shared";
import Link from "next/link";
import { useState } from "react";
import { OfferCard } from "@/components/ui";
import { api } from "@cashvapas/web-ui/api";
import { BUSINESS_URL } from "@/lib/links";
type Find = { q: string; category?: string; sort: string; campus?: string; kind?: "startup" | "partner" };
export function Feed({ first, find, campus }: { first: Page<Offer>; find: Find; campus?: string }) {
  const [items, setItems] = useState(first.items), [next, setNext] = useState(first.next), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function more() {
    setBusy(true); setError("");
    try { const p = await api.offers({ ...find, cursor: next! }); setItems((i) => [...i, ...p.items.filter((n) => !i.some((o) => o.id === n.id))]); setNext(p.next); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  // Paid places come first and say so. The same offer isn't shown again below.
  const paid = first.sponsored ?? [], rest = items.filter((o) => !paid.some((p) => p.id === o.id));
  if (!items.length) {
    const narrowed = find.q || find.category || find.campus;
    return <div className="empty"><h3>{find.q ? `Nothing matches “${find.q}” yet` : campus ? `Nothing here from ${campus} yet` : narrowed ? "Nothing in this category yet" : find.kind === "partner" ? "We’re still adding big stores" : "The first startups are joining now"}</h3>
      <p>{narrowed ? "Try a shorter word, another category or every campus." : find.kind === "partner" ? "Startups on Cashvapas already pay you back." : "We check each one before it appears here. Do you sell something on campus? You could be the first."}</p>
      {narrowed || find.kind === "partner" ? <Link className="btn" href="/explore">See every startup</Link> : <a className="btn" href={BUSINESS_URL}>List your startup</a>}</div>;
  }
  return <><div className="grid">{paid.map((o) => <OfferCard key={o.id} offer={o} eager sponsored />)}{rest.map((o, i) => <OfferCard key={o.id} offer={o} eager={i + paid.length < 4} />)}</div>
    {error && <p role="alert" className="error">{error}</p>}{next && <button className="btn more" onClick={more} disabled={busy}>{busy ? "Loading…" : "Show more"}</button>}</>;
}
