import { ApiError, palette, pct } from "@pehla/shared";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Drops } from "@/components/drops";
import { Matchbox } from "@/components/ui";
import { serverApi } from "@/lib/server";
import { OfferPanel } from "./offer";
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ r?: string }> };
const load = cache((slug: string) => serverApi.brand(slug).catch((e) => { if (e instanceof ApiError && e.status === 404) notFound(); throw e; }));
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { brand, offers } = await load((await params).slug);
  return { title: offers[0] ? `${pct(offers[0].publicBps)} back at ${brand.name}` : brand.name, description: brand.tagline, alternates: { canonical: `/b/${brand.slug}` } };
}
export default async function BrandPage({ params, searchParams }: Props) {
  const [{ brand, offers }, drops, { r }] = await Promise.all([load((await params).slug), serverApi.drops(), searchParams]), ref = typeof r === "string" ? r.slice(0, 20) : undefined, p = palette(brand.palette);
  return <><Drops first={drops} slug={brand.slug} sharedBy={ref} /><section className="band brand" style={{ "--ground": p.ground, "--deep": p.ink, "--paper": p.paper } as React.CSSProperties}>
    <Matchbox category={brand.category} index={brand.palette} name={brand.name} />
    <div className="sheet"><h1>{brand.name}</h1><p className="tagline">{brand.tagline}</p>
      {offers.length ? offers.map((o) => <OfferPanel key={o.id} offer={o} sharedBy={ref} />)
        : <p>There’s no cashback here right now. You can still <a href={brand.websiteUrl} rel="noopener nofollow">visit their store</a>.</p>}
    </div></section>
    {brand.story && <section className="band story"><h2>The story</h2><p>{brand.story}</p></section>}</>;
}
