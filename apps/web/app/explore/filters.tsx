"use client";
import type { Campus } from "@cashvapas/shared";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { exploreUrl, GOODS_SORTS, KINDS, PRICES, RATES, SORTS, TYPES, WAYS, type Filters as F } from "@/lib/explore";
export function Filters({ f, campuses }: { f: F; campuses: Campus[] }) {
  const router = useRouter(), [busy, start] = useTransition(), go = (x: Partial<F>) => start(() => router.push(exploreUrl({ ...f, ...x }), { scroll: false })), goods = f.view === "products";
  const pick = (id: string, name: string, value: string, list: readonly (readonly [string, string])[], set: (v: string) => void) => <div><label htmlFor={id}>{name}</label><select id={id} value={value} onChange={(e) => set(e.target.value)}>{list.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></div>;
  return <div className={`filters ${goods ? "four" : "six"}`} aria-busy={busy}>{campuses.length > 0 && pick("campus", "Campus", f.campus ?? "", [["", "Every campus"], ...campuses.map((c) => [c.slug, c.name] as const)], (v) => go({ campus: v || undefined }))}
    {goods ? <>{pick("type", "What", f.type, TYPES, (v) => go({ type: v as F["type"] }))}{pick("price", "Price", f.price, PRICES, (v) => go({ price: v as F["price"] }))}{pick("sort", "Sort by", f.sort, GOODS_SORTS, (v) => go({ sort: v as F["sort"] }))}<label className="agree"><input type="checkbox" checked={f.all} onChange={(e) => go({ all: e.target.checked })} /><span>Show what has run out too</span></label></>
      : <>{pick("from", "Who sells it", f.from, KINDS, (v) => go({ from: v as F["from"] }))}{pick("sells", "How they sell", f.sells, WAYS, (v) => go({ sells: v as F["sells"] }))}{pick("rate", "Cashback", f.rate, RATES, (v) => go({ rate: v as F["rate"] }))}{pick("sort", "Sort by", f.sort, SORTS, (v) => go({ sort: v as F["sort"] }))}<label className="agree"><input type="checkbox" checked={f.open} onChange={(e) => go({ open: e.target.checked })} /><span>Open now</span></label></>}</div>;
}
