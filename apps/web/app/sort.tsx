"use client";
import { useRouter } from "next/navigation";
export function Sort({ value }: { value: string }) {
  const router = useRouter();
  return <form><label className="sr" htmlFor="sort">Sort by</label><select id="sort" value={value} onChange={(e) => { const p = new URLSearchParams(location.search); p.set("sort", e.target.value); router.push(`/?${p}`, { scroll: false }); }}><option value="popular">Most popular</option><option value="new">Newest</option><option value="rate">Highest cashback</option></select></form>;
}
