import { AMAZON_NOTICE, ApiError, back, isAmazon } from "@cashvapas/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Drops } from "@/components/drops";
import { Save } from "@/components/save";
import { imageUrl, Matchbox, Rating, Star } from "@/components/ui";
import { serverApi } from "@/lib/server";
import { OfferPanel } from "./offer";
import { Shots } from "./shots";
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ r?: string }> };
const load = cache((slug: string) => serverApi.brand(slug).catch((e) => { if (e instanceof ApiError && e.status === 404) notFound(); throw e; }));
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { brand, offers } = await load((await params).slug);
  return { title: offers[0] && brand.reward !== "none" ? `${back(offers[0].publicBps, brand.reward)} at ${brand.name}` : brand.name, description: brand.tagline, alternates: { canonical: `/b/${brand.slug}` }, ...(brand.photo && { openGraph: { images: [imageUrl(brand.photo)] } }) };
}
const month = (s: string) => new Date(s).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
export default async function BrandPage({ params, searchParams }: Props) {
  const [{ brand: b, offers, reviews }, drops, { r }] = await Promise.all([load((await params).slug), serverApi.drops(), searchParams]), ref = typeof r === "string" ? r.slice(0, 20) : undefined;
  return <><Drops first={drops} slug={b.slug} sharedBy={ref} /><section className="band brand"><Shots brand={b} />
      <div className="buy"><h1>{b.name}</h1><p className="tagline">{b.tagline}</p>{b.campus && <p className="soft">Built at {b.campus}</p>}
        <div className="facts">{b.rating ? <Rating brand={b} count /> : <span />}{b.customers > 0 ? <span>{b.customers.toLocaleString("en-IN")} {b.customers === 1 ? "customer" : "customers"} from Cashvapas</span> : <span />}<Save slug={b.slug} name={b.name} /></div>
        {offers.length ? offers.map((o) => <OfferPanel key={o.id} offer={o} sharedBy={ref} />) : <p>There’s no cashback here right now. You can still <a href={b.websiteUrl} rel="noopener nofollow">visit their store</a>.</p>}{isAmazon(b.websiteUrl) && <p className="soft" style={{ marginTop: 14 }}>{AMAZON_NOTICE}</p>}</div></section>
    <section className="band about"><div>{b.story && <><h2>The story</h2><p>{b.story}</p></>}{b.traction && <p style={{ marginTop: 20 }}><Link href={`/b/${b.slug}/traction`}>See their verified numbers</Link></p>}
        {reviews.length > 0 && <><h2 style={{ marginTop: b.story ? 48 : 0, marginBottom: 8 }}>From people who bought it</h2><ul className="reviews">{reviews.map((x) => <li key={x.id}><div className="split"><span className="stars" role="img" aria-label={`${x.rating} out of 5`}>{Array.from({ length: x.rating }, (_, i) => <Star key={i} size={18} />)}</span><span className="soft">Customer {x.number}, {month(x.createdAt)}</span></div>
          {x.body && <p style={{ marginTop: 6 }}>{x.body}</p>}{x.reply && <p className="reply"><b>{b.name}:</b> {x.reply}</p>}</li>)}</ul></>}</div>
      {!b.partner && <div className="next"><Matchbox brand={b} number={b.customers + 1} /><p><b>Customer {(b.customers + 1).toLocaleString("en-IN")} could be you.</b><br />Your first order gets you this numbered label, for good.</p></div>}</section></>;
}
