"use client";
import { inr, isAmazon, type AdminDeals } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { Field } from "@cashvapas/web-ui/form";
import { useCallback, useEffect, useState } from "react";
import { day, SITE, when } from "@/components/bits";
import { useDesk } from "@/components/shell";
type Row = AdminDeals["deals"][number];
export default function Deals() {
  const { d: desk, busy, run } = useDesk(), [d, setD] = useState<AdminDeals>(), [error, setError] = useState(""), [text, setText] = useState("");
  const load = useCallback(() => api.adminDeals().then((r) => { setD(r); setError(""); }, (e) => setError(e.message)), []);
  // The shell checks for new work every 20 seconds, and this list follows it.
  useEffect(() => { load(); }, [load, desk]);
  const act = (f: () => Promise<unknown>) => run(async () => { try { await f(); } finally { await load(); } });
  if (!d) return <><h1>Deals</h1>{error ? <p role="alert" className="error">{error}</p> : <p aria-busy>Loading…</p>}</>;
  const review = d.deals.filter((x) => x.status === "review"), live = d.deals.filter((x) => x.status === "live");
  return <><h1>Deals</h1><p className="lead">Offers at other shops. Nothing reaches the shop until you publish it.</p>{error && <p role="alert" className="error">{error}</p>}
    <h2>Add a deal</h2><form className="paste" onSubmit={(e) => { e.preventDefault(); act(async () => { await api.adminDealPaste(text); setText(""); }); }}>
      <Field id="paste" label="Paste a message, with its link" hint="We pick out the name, price and coupon, and you check them before anyone sees the deal. Use only what you’re allowed to share."><textarea id="paste" required rows={5} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} /></Field><button className="btn" disabled={busy}>Add to review</button></form>
    <h2>To review</h2>{review.length ? <ul className="dealdesk">{review.map((x) => <Review key={`${x.id}:${x.rev}:${x.link}`} x={x} busy={busy} act={act} />)}</ul> : <p>No deals are waiting.</p>}
    <h2>In the shop</h2>{live.length ? <ul className="rows">{live.map((x) => <li key={x.id}><div><b><a href={x.url} target="_blank" rel="noopener noreferrer">{x.title}</a></b><span>{[x.pricePaise && inr(x.pricePaise), x.host, x.endsAt && `until ${day(x.endsAt)}`].filter(Boolean).join(", ")}</span></div><div className="acts"><button className="btn small ghost" disabled={busy} onClick={() => act(() => api.adminDealRemove(x.id))}>Take down</button></div></li>)}</ul> : <p>None right now. <a href={`${SITE}/deals`} target="_blank" rel="noopener">See the page</a></p>}</>;
}
const rupees = (p: number | null) => (p ? String(p / 100) : "");
/** Typed rupees to whole paise, or null when it's empty. */
const paise = (s: string) => { const n = Math.round(Number(s) * 100); return s.trim() && n > 0 ? n : null; };
function Review({ x, busy, act }: { x: Row; busy: boolean; act: (f: () => Promise<unknown>) => Promise<void> }) {
  const [f, set] = useState({ title: x.title, url: x.url, price: rupees(x.pricePaise), was: rupees(x.wasPaise), code: x.code ?? "", days: "3" });
  const on = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => set({ ...f, [k]: e.target.value }), id = (k: string) => `${k}-${x.id}`;
  return <li><div className="post"><b>What was pasted</b><span className="soft">{when(x.postedAt)}</span><p>{x.body}</p></div>
    <form className="offerform" onSubmit={(e) => { e.preventDefault(); act(() => api.adminDealPublish(x.id, { rev: x.rev, title: f.title, url: f.url, pricePaise: paise(f.price), wasPaise: paise(f.was), code: f.code.trim() || null, days: Number(f.days) })); }}>
      <Field id={id("title")} label="Name" wide><input id={id("title")} required minLength={3} maxLength={120} value={f.title} onChange={on("title")} /></Field>
      <Field id={id("url")} label="Link" wide hint={x.link === "new" ? "Checking where it goes…" : x.link === "ok" ? `Opens ${x.host}` : "We couldn’t follow this link. Open it yourself first."}><input id={id("url")} type="url" required maxLength={2000} value={f.url} onChange={on("url")} /></Field>
      {isAmazon(x.host) && <p className="note wide">Amazon doesn’t allow prices we typed ourselves. We leave the price off this deal in the shop. Take it out of the name before you publish.</p>}
      <Field id={id("price")} label="Price now, ₹"><input id={id("price")} type="number" min="0.01" step="0.01" value={f.price} onChange={on("price")} /></Field><Field id={id("was")} label="Price before, ₹"><input id={id("was")} type="number" min="0.01" step="0.01" value={f.was} onChange={on("was")} /></Field>
      <Field id={id("code")} label="Coupon code"><input id={id("code")} maxLength={30} value={f.code} onChange={on("code")} /></Field><Field id={id("days")} label="Show for"><select id={id("days")} value={f.days} onChange={on("days")}><option value="1">1 day</option><option value="3">3 days</option><option value="7">7 days</option><option value="14">14 days</option></select></Field>
      <div className="acts wide"><button className="btn small" disabled={busy}>Publish</button><a className="btn small ghost" href={x.url} target="_blank" rel="noopener noreferrer">Open the link</a><button type="button" className="btn small ghost" disabled={busy} onClick={() => act(() => api.adminDealRemove(x.id))}>Reject</button></div></form></li>;
}
