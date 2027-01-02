import { AMAZON_NOTICE, CATEGORIES, isAmazon, type Offer } from "@cashvapas/shared";
import { Label } from "@cashvapas/web-ui/art";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DealCard } from "@/components/deal";
import { Drops } from "@/components/drops";
import { Pile } from "@/components/pile";
import { ProductCard } from "@/components/product";
import { OfferCard, Trail } from "@/components/ui";
import { exploreUrl } from "@/lib/explore";
import { BUSINESS_URL } from "@/lib/links";
import { serverApi } from "@/lib/server";
import { CampusPick } from "./campus";
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
/** One offer from each startup, the first one listed. */
const one = (o: Offer[]) => o.filter((x, i) => o.findIndex((y) => y.brand.slug === x.brand.slug) === i);
export default async function Home({ searchParams }: Props) {
  // Filters used to live here. Old links still lead to the same results.
  const s = await searchParams, old = exploreUrl(s); if (old !== "/explore") redirect(old);
  const { campuses } = await serverApi.campuses(), picked = (await cookies()).get("campus")?.value, campus = campuses.find((c) => c.slug === picked);
  const [all, drops, { deals }, big] = await Promise.all([serverApi.offers({ kind: "startup" }), serverApi.drops(), serverApi.deals(), serverApi.offers({ kind: "partner" })]);
  const near = campus && await serverApi.offers({ kind: "startup", campus: campus.slug }), nobody = !!campus && !near!.items.length, page = near && !nobody ? near : all, at = campus && !nobody ? campus.slug : undefined;
  const [newest, { items: goods }] = await Promise.all([serverApi.offers({ kind: "startup", sort: "new", campus: at }), serverApi.products({ campus: at })]);
  // Paid places come first and say so. Nothing is shown twice on this page.
  const paid = page.sponsored ?? [], selling = one([...paid, ...page.items]).slice(0, 8), fresh = one(newest.items).filter((o) => !selling.some((x) => x.brand.slug === o.brand.slug)).slice(0, 4), where = at ? ` at ${campus!.name}` : "";
  return <>
    <section className="hero"><div className="say"><h1>Be their first customer</h1><p>Shop from startups built on campus. They pay you back in real cash, straight to your UPI.</p>
        <form action="/explore" role="search"><label className="sr" htmlFor="q">Search startups</label><input id="q" name="q" type="search" maxLength={60} placeholder="Search chai, tees, notes…" /><button className="btn">Search</button></form>
        {campuses.length > 0 && <CampusPick campuses={campuses} value={campus?.slug} />}</div>
      <div className="show"><Pile brands={one(page.items).map((o) => o.brand)} />{one(page.items).length >= 3 && <p>Every buyer gets a numbered label. These are next.</p>}</div></section>
    {nobody && <section className="band note2" role="status"><p><b>No startups at {campus.name} yet.</b> Here’s what other campuses are selling. Know someone who should be here? <a href={BUSINESS_URL}>They can list for free</a>.</p></section>}
    <section className="band" aria-labelledby="selling">{selling.length ? <><div className="headrow"><h2 id="selling">Selling now{where}</h2><Link href={exploreUrl({ campus: at })}>See all</Link></div><div className="grid">{selling.map((o, i) => <OfferCard key={o.id} offer={o} eager={i < 4} sponsored={paid.some((p) => p.id === o.id)} />)}</div></>
      : <><h2 id="selling">Selling now</h2><div className="empty"><h3>The first startups are joining now</h3><p>We check each one before it appears here. Do you sell something on campus? You could be the first.</p><a className="btn" href={BUSINESS_URL}>List your startup</a></div></>}</section>
    <Drops first={drops} />
    {goods.length > 0 && <section className="band" aria-labelledby="goods"><div className="headrow"><h2 id="goods">Things to buy{where}</h2><Link href={exploreUrl({ view: "products", campus: at })}>See all</Link></div><div className="grid">{goods.slice(0, 4).map((p) => <ProductCard key={p.id} product={p} />)}</div></section>}
    {fresh.length > 0 && <section className="band" aria-labelledby="new"><div className="headrow"><h2 id="new">New{where || " on Cashvapas"}</h2><Link href={exploreUrl({ sort: "new", campus: at })}>See all</Link></div><div className="grid">{fresh.map((o) => <OfferCard key={o.id} offer={o} />)}</div></section>}
    <section className="band kinds" aria-labelledby="kinds"><h2 id="kinds">Look by category</h2><ul>{CATEGORIES.map((c, i) => <li key={c.id}><Link href={exploreUrl({ category: c.id, campus: at })}><Label category={c.id} index={i} />{c.name}</Link></li>)}</ul></section>
    {big.items.length > 0 && <section className="band" aria-labelledby="big"><div className="headrow"><h2 id="big">Big stores</h2><Link href="/big-stores">See all</Link></div><div className="grid">{big.items.slice(0, 4).map((o) => <OfferCard key={o.id} offer={o} />)}</div></section>}
    {deals.length > 0 && <section className="band" aria-labelledby="deals"><div className="headrow"><h2 id="deals">Deals from other shops</h2><Link href="/deals">See all</Link></div><ul className="deals">{deals.slice(0, 3).map((d) => <DealCard key={d.id} deal={d} />)}</ul>{deals.slice(0, 3).some((d) => isAmazon(d.host) && d.store) && <p className="soft" style={{ marginTop: 14 }}>{AMAZON_NOTICE}</p>}</section>}
    <section className="band promise"><div><h2>Cashback you can check</h2><p>Every order shows where it is, from your visit to your UPI. If one doesn’t show up, tell us. The startup has 72 hours to answer. If it doesn’t, a person on our team looks at it and decides.</p><p><Link href="/help">How cashback works</Link></p></div>
      <div className="slip" aria-label="Example order"><div className="split"><b>Example order</b><b className="good">₹108 back</b></div>
        <Trail steps={[{ what: "You visited the store", when: "3 March, 6:40 pm", state: "done" }, { what: "The store reported your order", when: "3 March, 6:52 pm", state: "done" }, { what: "The return window closed", when: "17 March", state: "done" }, { what: "Ready to send to your UPI", when: "17 March", state: "done" }]} /></div></section>
    <section className="band pitch"><div><h2>Built something people should buy?</h2><p>Sell in chats, in person or on your own website. Listing is free, and you pay only when someone orders.</p></div><a href={BUSINESS_URL} className="btn light">List your startup</a></section></>;
}
