"use client";
import type { Campus } from "@cashvapas/shared";
import { useRouter } from "next/navigation";
export function Sort({ value, campuses, campus }: { value: string; campuses: Campus[]; campus?: string }) {
  const router = useRouter(), set = (key: string, v: string) => { const p = new URLSearchParams(location.search); if (v) p.set(key, v); else p.delete(key); router.push(`/?${p}`, { scroll: false }); };
  return <form>{campuses.length > 0 && <><label className="sr" htmlFor="campus">Campus</label><select id="campus" value={campus ?? ""} onChange={(e) => set("campus", e.target.value)}><option value="">Every campus</option>{campuses.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select></>}
    <label className="sr" htmlFor="sort">Sort by</label><select id="sort" value={value} onChange={(e) => set("sort", e.target.value)}><option value="popular">Most popular</option><option value="new">Newest</option><option value="rate">Highest cashback</option></select></form>;
}
