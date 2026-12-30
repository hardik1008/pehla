import { AMAZON_NOTICE, isAmazon } from "@cashvapas/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { DealCard } from "@/components/deal";
import { serverApi } from "@/lib/server";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Deals", description: "Deals from other shops, picked by the Cashvapas team." };
export default async function Deals() {
  const { deals } = await serverApi.deals();
  return <section className="band"><h1>Deals from other shops</h1><p>Picked by our team. Prices are set by each shop and can change at any time, so check before you pay.{deals.some((d) => d.store?.tracked) && " We may earn a commission when you buy."}</p>{deals.some((d) => isAmazon(d.host) && d.store) && <p className="soft">{AMAZON_NOTICE}</p>}
    {deals.length ? <ul className="deals">{deals.map((d) => <DealCard key={d.id} deal={d} />)}</ul> : <div className="empty" style={{ marginTop: 28 }}><p>No deals right now. Startups on Cashvapas still pay you back on every order.</p><Link className="btn" href="/">See startups</Link></div>}</section>;
}
