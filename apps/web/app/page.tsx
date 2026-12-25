import { CATEGORIES } from "@pehla/shared";
import Link from "next/link";
import { Drops } from "@/components/drops";
import { Matchbox } from "@/components/ui";
import { serverApi } from "@/lib/server";
import { Feed } from "./feed";
type Props = { searchParams: Promise<{ q?: string; category?: string }> };
export default async function Home({ searchParams }: Props) {
  const s = await searchParams, q = typeof s.q === "string" ? s.q.slice(0, 60) : "";
  const category = CATEGORIES.find((c) => c.id === s.category);
  const [page, drops] = await Promise.all([serverApi.offers({ q, category: category?.id }), serverApi.drops()]);
  return <>
    <section className="band hero"><div>
      <h1>Be their first customer</h1>
      <p>Shop from startups built on campus. They pay you back in real cash, straight to your UPI.</p>
      <form action="/" role="search"><label className="sr" htmlFor="q">Search startups</label>
        <input id="q" name="q" type="search" defaultValue={q} placeholder="Search chai, tees, notes…" /><button className="btn">Search</button></form>
    </div><div className="pile">
      <Matchbox category="tech" index={1} name="Humm Audio" /><Matchbox category="food" index={0} name="Tapri Labs" /><Matchbox category="fashion" index={3} name="Second Row" />
    </div></section>
    {!q && !category && <Drops first={drops} />}
    <section className="band" aria-labelledby="feed">
      <nav className="chips" aria-label="Categories"><Link href="/" aria-current={!category ? "page" : undefined}>All</Link>
        {CATEGORIES.map((c) => <Link key={c.id} href={`/?category=${c.id}`} scroll={false} aria-current={c.id === category?.id ? "page" : undefined}>{c.name}</Link>)}</nav>
      <h2 id="feed">{q ? `Results for “${q}”` : category ? category.name : "Selling right now"}</h2>
      <Feed key={`${q}|${category?.id}`} first={page} q={q} category={category?.id} />
    </section>
    <section className="band how"><h2>How you get paid</h2><ol>
      <li><h3>Shop from here</h3><p>Open a startup on Pehla and tap through to its store. That tap is how we know it was you.</p></li>
      <li><h3>Wait out the return window</h3><p>Your cashback shows in your wallet when the store reports your order. It unlocks once returns close, usually in 7 to 14 days.</p></li>
      <li><h3>Send it to your UPI</h3><p>Withdraw from ₹100. It’s money, not points or coupons.</p></li></ol></section>
    <section className="band pitch"><div><h2>Built something people should buy?</h2><p>List it for free. You pay only when someone orders, and your offer hides itself when its budget runs out.</p></div><Link href="/studio" className="btn light">List your startup</Link></section>
  </>;
}
