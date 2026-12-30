import { AMAZON_NOTICE, CATEGORIES, isAmazon } from "@cashvapas/shared";
import Link from "next/link";
import { DealCard } from "@/components/deal";
import { Drops } from "@/components/drops";
import { Matchbox, OfferCard, Trail } from "@/components/ui";
import { serverApi } from "@/lib/server";
import { Feed } from "./feed";
import { Sort } from "./sort";
type Props = { searchParams: Promise<{ q?: string; category?: string; sort?: string; campus?: string }> };
export default async function Home({ searchParams }: Props) {
  const s = await searchParams, q = typeof s.q === "string" ? s.q.slice(0, 60) : "", category = CATEGORIES.find((c) => c.id === s.category), sort = s.sort === "new" || s.sort === "rate" ? s.sort : "popular", campusSlug = typeof s.campus === "string" ? s.campus.slice(0, 60) : undefined;
  // Searching looks everywhere. Otherwise big stores get a row of their own, so they don't crowd out startups.
  const kind = q ? undefined : "startup" as const;
  const [page, drops, { campuses }, { deals }, big] = await Promise.all([serverApi.offers({ q, category: category?.id, sort, campus: campusSlug, kind }), serverApi.drops(), serverApi.campuses(), serverApi.deals(), q || campusSlug ? null : serverApi.offers({ kind: "partner", category: category?.id })]), campus = campuses.find((c) => c.slug === campusSlug), open = campuses.filter((c) => c.startups || c === campus);
  const at = (id?: string) => { const p = new URLSearchParams({ ...(id && { category: id }), ...(sort !== "popular" && { sort }), ...(campus && { campus: campus.slug }) }).toString(); return p ? `/?${p}` : "/"; };
  return <>
    <section className="hero"><picture><source media="(max-width:820px)" srcSet="/hero-phone.webp" /><img src="/hero.webp" srcSet="/hero-1440.webp 1440w, /hero.webp 2600w" sizes="100vw" width={2600} height={1092} alt="Products from startups on Cashvapas: canned chai, sunscreen, tees, headphones, a potted herb and a notebook" fetchPriority="high" /></picture>
      <h1>Be their first customer</h1>
      <div><p>Shop from startups built on campus. They pay you back in real cash, straight to your UPI.</p>
        <form action="/" role="search"><label className="sr" htmlFor="q">Search startups</label><input id="q" name="q" type="search" defaultValue={q} placeholder="Search chai, tees, notes…" /><button className="btn">Search</button></form></div></section>
    <section className="band" aria-labelledby="feed"><h2 id="feed" className={q || campus ? "" : "sr"} style={q || campus ? { marginBottom: 16 } : undefined}>{q ? `Results for “${q}”` : campus ? `From ${campus.name}` : category ? category.name : "Startups selling now"}</h2>
      <div className="bar"><nav className="chips" aria-label="Categories"><Link href={at()} scroll={false} aria-current={!category ? "page" : undefined}>Everything</Link>
        {CATEGORIES.map((c) => <Link key={c.id} href={at(c.id)} scroll={false} aria-current={c.id === category?.id ? "page" : undefined}>{c.name}</Link>)}</nav><Sort value={sort} campuses={open} campus={campus?.slug} /></div>
      <Feed key={`${q}|${category?.id}|${sort}|${campus?.slug}`} first={page} q={q} category={category?.id} sort={sort} campus={campusSlug} kind={kind} /></section>
    {!!big?.items.length && <section className="band" aria-labelledby="big"><div className="headrow"><h2 id="big">Big stores</h2><Link href="/big-stores">See all</Link></div><div className="grid" style={{ marginTop: 24 }}>{big.items.slice(0, 4).map((o) => <OfferCard key={o.id} offer={o} />)}</div></section>}
    {!q && !category && !campus && <Drops first={drops} />}
    {!q && !category && !campus && deals.length > 0 && <section className="band" aria-labelledby="deals"><div className="headrow"><h2 id="deals">Deals from other shops</h2><Link href="/deals">See all</Link></div><ul className="deals">{deals.slice(0, 3).map((d) => <DealCard key={d.id} deal={d} />)}</ul>{deals.slice(0, 3).some((d) => isAmazon(d.host) && d.store) && <p className="soft" style={{ marginTop: 14 }}>{AMAZON_NOTICE}</p>}</section>}
    <section className="band promise"><div><h2>Cashback you can check</h2><p>Every order shows where it is, from your visit to your UPI. If one doesn’t show up, tell us. The startup has 72 hours to answer, and if it doesn’t, we approve your cashback.</p><p><Link href="/help">How cashback works</Link></p></div>
      <div className="slip" aria-label="Example order"><div className="split"><b>Example order</b><b className="good">₹108 back</b></div>
        <Trail steps={[{ what: "You visited the store", when: "3 March, 6:40 pm", state: "done" }, { what: "The store reported your order", when: "3 March, 6:52 pm", state: "done" }, { what: "The return window closed", when: "17 March", state: "done" }, { what: "Ready to send to your UPI", when: "17 March", state: "done" }]} /></div></section>
    <section className="band first"><div className="pile">{([["Humm Audio", "tech", 1, 31], ["Tapri Labs", "food", 0, 7], ["Second Row", "fashion", 3, 12]] as const).map(([name, cat, palette, n]) => <Matchbox key={name} brand={{ name, category: cat, palette }} number={n} />)}</div>
      <div><h2>Your number is yours for good</h2><p>Buy from a startup and you get a numbered label: customer 7, or 70, or 7,000. When they’re everywhere, you’ll have proof you were there first.</p></div></section>
    <section className="band pitch"><div><h2>Built something people should buy?</h2><p>Connect your Shopify, WooCommerce, Instagram or own store in a few minutes. You pay only when someone orders.</p></div><Link href="/studio" className="btn light">List your startup</Link></section></>;
}
