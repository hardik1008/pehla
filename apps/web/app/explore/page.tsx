import { CATEGORIES } from "@cashvapas/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { exploreUrl, readFilters } from "@/lib/explore";
import { serverApi } from "@/lib/server";
import { Feed } from "./feed";
import { Filters } from "./filters";
import { Goods } from "./goods";
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
export const metadata: Metadata = { title: "Explore", description: "Find startups and stores by category, campus and cashback." };
export default async function Explore({ searchParams }: Props) {
  const f = readFilters(await searchParams), kind = f.from === "all" ? undefined : f.from, find = { q: f.q, category: f.category, sort: f.sort, campus: f.campus, kind, sells: f.sells || undefined, rate: f.rate || undefined, open: f.open ? "1" : undefined };
  const goods = f.view === "products", findGoods = { q: f.q || undefined, category: f.category, campus: f.campus, kind: f.type || undefined, max: f.price ? `${f.price}00` : undefined, all: f.all ? "1" : undefined, sort: f.sort === "price" ? "price" as const : undefined };
  const [page, items, { campuses }] = await Promise.all([goods ? null : serverApi.offers({ ...find, sort: f.sort }), goods ? serverApi.products(findGoods) : null, serverApi.campuses()]), campus = campuses.find((c) => c.slug === f.campus), category = CATEGORIES.find((c) => c.id === f.category);
  const what = category?.name ?? (goods ? "For sale" : f.from === "partner" ? "Big stores" : f.from === "all" && !f.q ? "Everyone" : "Startups"), title = f.q ? `Results for “${f.q}”` : campus ? `${what} at ${campus.name}` : what;
  return <section className="band explore"><h1>Explore</h1>
    <form className="find" action="/explore" role="search"><label className="sr" htmlFor="q">Search startups and stores</label><input key={f.q} id="q" name="q" type="search" maxLength={60} defaultValue={f.q} placeholder="Search chai, tees, notes…" />
      {goods && <input type="hidden" name="view" value="products" />}{goods && f.type && <input type="hidden" name="type" value={f.type} />}{goods && f.price && <input type="hidden" name="price" value={f.price} />}{goods && f.all && <input type="hidden" name="all" value="1" />}{f.category && <input type="hidden" name="category" value={f.category} />}{f.campus && <input type="hidden" name="campus" value={f.campus} />}{f.sort !== (goods ? "new" : "popular") && <input type="hidden" name="sort" value={f.sort} />}{!goods && f.sells && <input type="hidden" name="sells" value={f.sells} />}{!goods && f.rate && <input type="hidden" name="rate" value={f.rate} />}{!goods && f.open && <input type="hidden" name="open" value="1" />}<button className="btn">Search</button></form>
    <nav className="views" aria-label="What to look at"><Link href={exploreUrl({ q: f.q, category: f.category, campus: f.campus })} scroll={false} aria-current={!goods ? "page" : undefined}>Startups and stores</Link><Link href={exploreUrl({ q: f.q, category: f.category, campus: f.campus, view: "products" })} scroll={false} aria-current={goods ? "page" : undefined}>Products</Link></nav>
    <nav className="chips" aria-label="Categories"><Link href={exploreUrl({ ...f, category: undefined })} scroll={false} aria-current={!category ? "page" : undefined}>Everything</Link>
      {CATEGORIES.map((c) => <Link key={c.id} href={exploreUrl({ ...f, category: c.id })} scroll={false} aria-current={c.id === f.category ? "page" : undefined}>{c.name}</Link>)}</nav>
    <Filters f={f} campuses={campuses} />
    <div className="headrow" role="status"><h2 id="feed">{title}</h2>{exploreUrl(f) !== exploreUrl({ view: f.view }) && <Link href={exploreUrl({ view: f.view })}>Clear all</Link>}</div>
    {items ? <Goods key={exploreUrl(f)} first={items} find={findGoods} narrowed={exploreUrl(f) !== exploreUrl({ view: f.view })} /> : <Feed key={exploreUrl(f)} first={page!} find={find} campus={campus?.name} />}</section>;
}
