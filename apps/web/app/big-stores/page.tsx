import type { Metadata } from "next";
import Link from "next/link";
import { OfferCard } from "@/components/ui";
import { serverApi } from "@/lib/server";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Big stores", description: "Shop at the big stores through Cashvapas and get something back." };
export default async function BigStores() {
  const { items } = await serverApi.offers({ kind: "partner" });
  return <section className="band"><h1>Big stores</h1><p>Go through us before you buy. The store pays us a commission, and we share it with you wherever the store allows it.</p>
    {items.length ? <div className="grid" style={{ marginTop: 28 }}>{items.map((o, i) => <OfferCard key={o.id} offer={o} eager={i < 4} />)}</div> : <div className="empty" style={{ marginTop: 28 }}><p>We’re still adding these. Startups on Cashvapas already pay you back.</p><Link className="btn" href="/">See startups</Link></div>}</section>;
}
