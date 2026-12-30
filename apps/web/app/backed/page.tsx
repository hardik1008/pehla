"use client";
import { back, type Backed } from "@cashvapas/shared";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Save } from "@/components/save";
import { Matchbox, Photo, Star } from "@/components/ui";
import { useRequireUser } from "@cashvapas/web-ui/user";
import { api } from "@cashvapas/web-ui/api";
export default function BackedPage() {
  const user = useRequireUser(), [d, setD] = useState<Backed>(), [error, setError] = useState("");
  const load = useCallback(() => api.backed().then(setD, (e) => setError(e.message)), []);
  useEffect(() => { if (user) load(); }, [user, load]);
  if (!d) return <section className="band"><h1>Startups you backed</h1>{error ? <p role="alert" className="error">{error}</p> : <p aria-busy>Loading…</p>}</section>;
  return <><section className="band"><h1>Startups you backed</h1>
      {d.backed.length ? <ul className="kept">{d.backed.map((b) => <li key={b.brand.slug}><Link href={`/b/${b.brand.slug}`}><Matchbox brand={b.brand} number={b.number} /></Link><p className="soft">{b.orders === 1 ? "One order" : `${b.orders} orders`} since {new Date(b.since).toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</p><Review slug={b.brand.slug} name={b.brand.name} first={b.review} done={load} /></li>)}</ul>
        : <div className="empty" style={{ marginTop: 24 }}><p>Your first order gets you a numbered label. The lower the number, the earlier you were.</p><Link href="/" className="btn">Find something to buy</Link></div>}</section>
    <section className="band" style={{ paddingTop: 0 }}><h2>Saved</h2>{d.saved.length ? <div className="grid">{d.saved.map(({ brand: b, publicBps }) => <article key={b.slug} className="card"><div className="pic"><Photo brand={b} /></div><Save slug={b.slug} name={b.name} /><h3><Link href={`/b/${b.slug}`}>{b.name}</Link></h3><p>{b.tagline}</p><p className="rate">{publicBps ? <strong>{back(publicBps, b.reward)}</strong> : "No cashback right now"}</p></article>)}</div>
      : <p>Tap the heart on any startup to keep it here. We’ll tell you when it has a drop coming.</p>}</section></>;
}
function Review({ slug, name, first, done }: { slug: string; name: string; first: { rating: number; body: string } | null; done: () => void }) {
  const [open, setOpen] = useState(false), [rating, setRating] = useState(first?.rating ?? 0), [body, setBody] = useState(first?.body ?? ""), [error, setError] = useState("");
  const send = async (e: React.FormEvent) => { e.preventDefault(); setError(""); try { await api.review(slug, rating, body); setOpen(false); done(); } catch (x) { setError((x as Error).message); } };
  return <form className="report" onSubmit={send}><div className="rateit" role="group" aria-label={`Rate ${name}`}>{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" className={n <= rating ? "on" : ""} aria-pressed={n === rating} aria-label={`${n} out of 5`} onClick={() => { setRating(n); setOpen(true); }}><Star size={28} /></button>)}</div>
    {open ? <><label htmlFor={`r-${slug}`}>What was it like?</label><textarea id={`r-${slug}`} rows={3} maxLength={600} value={body} onChange={(e) => setBody(e.target.value)} />{error && <p role="alert" className="error">{error}</p>}<button className="btn small">Post review</button><p className="soft">Shown with your customer number, never your name.</p></> : first?.body && <p>{first.body}</p>}</form>;
}
