"use client";
import type { Page, Product } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import Link from "next/link";
import { useState } from "react";
import { ProductCard } from "@/components/product";
export function Goods({ first, find, narrowed }: { first: Page<Product>; find: Parameters<typeof api.products>[0]; narrowed: boolean }) {
  const [items, setItems] = useState(first.items), [next, setNext] = useState(first.next), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function more() { setBusy(true); setError(""); try { const p = await api.products({ ...find, page: next! }); setItems((i) => [...i, ...p.items.filter((n) => !i.some((o) => o.id === n.id))]); setNext(p.next); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }
  if (!items.length) return <div className="empty"><h3>{narrowed ? "Nothing matches that yet" : "Nothing is listed yet"}</h3><p>{narrowed ? "Try a shorter word, a higher price or another category." : "Startups are still adding what they sell. You can browse the startups themselves."}</p><Link className="btn" href={narrowed ? "/explore?view=products" : "/explore"}>{narrowed ? "See everything for sale" : "See every startup"}</Link></div>;
  return <><div className="grid">{items.map((p, i) => <ProductCard key={p.id} product={p} eager={i < 4} />)}</div>{error && <p role="alert" className="error">{error}</p>}{next && <button className="btn more" onClick={more} disabled={busy}>{busy ? "Loading…" : "Show more"}</button>}</>;
}
