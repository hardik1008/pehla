import { ApiError } from "@cashvapas/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { price, ProductCard, ProductPhoto } from "@/components/product";
import { imageUrl, Rating } from "@/components/ui";
import { serverApi } from "@/lib/server";
import { Buy } from "./buy";
type Props = { params: Promise<{ id: string }> };
const load = cache((id: string) => serverApi.product(id).catch((e) => { if (e instanceof ApiError && (e.status === 404 || e.status === 400)) notFound(); throw e; }));
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { product: p } = await load((await params).id);
  return { title: `${p.name} by ${p.brand.name}`, description: p.about || p.brand.tagline, alternates: { canonical: `/p/${p.id}` }, ...(p.photo && { openGraph: { images: [imageUrl(p.photo)] } }) };
}
export default async function ProductPage({ params }: Props) {
  const { product: p } = await load((await params).id), { products, offers } = await serverApi.brand(p.brand.slug), offer = offers.find((o) => o.id === p.offer?.id), more = products.filter((x) => x.id !== p.id && x.available).slice(0, 4);
  return <><section className="band brand"><ProductPhoto p={p} large eager />
      <div className="buy"><div><h1>{p.name}</h1><p className="price">{price(p)}</p></div><p className="tagline">{p.kind === "service" ? "A service" : "Sold"} by <Link href={`/b/${p.brand.slug}`}>{p.brand.name}</Link></p>{p.brand.rating && <div><Rating brand={p.brand} count /></div>}
        {p.about && <p style={{ whiteSpace: "pre-line" }}>{p.about}</p>}
        {!p.available ? <p className="note"><b>Not available right now.</b> {p.brand.name} marked it as run out.</p> : offer ? <Buy p={p} offer={offer} /> : <p>There’s no cashback on this right now. <Link href={`/b/${p.brand.slug}`}>See {p.brand.name}</Link></p>}</div></section>
    {more.length > 0 && <section className="band" style={{ paddingTop: 0 }}><h2>More from {p.brand.name}</h2><div className="grid">{more.map((x) => <ProductCard key={x.id} product={x} own />)}</div></section>}</>;
}
