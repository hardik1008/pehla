"use client";
import { inr, pct, type Studio } from "@pehla/shared";
import { useCallback, useEffect, useState } from "react";
import { useConfirm } from "@/components/confirm";
import { useRequireUser } from "@/components/user";
import { api } from "@/lib/api";
import { DailyBars } from "./bars";
import { BrandForm, DropForm, OfferForm } from "./forms";
const STATUS = { review: "In review", live: "Live", paused: "Paused", rejected: "Not approved" };
export default function StudioPage() {
  const guard = useConfirm(), user = useRequireUser(), [s, setS] = useState<Studio>(), [error, setError] = useState(""), [adding, setAdding] = useState(false), [dropping, setDropping] = useState(false), [secret, setSecret] = useState<{ brandId: string; secret: string }>();
  const load = useCallback(() => api.studio().then(setS, (e) => setError(e.message)), []);
  useEffect(() => { if (user) load(); }, [user, load]);
  const run = (p: Promise<unknown>) => { setError(""); return p.then(load, (e) => setError(e.message)); };
  if (!s) return <section className="band"><h1>Studio</h1>{error ? <p role="alert" className="error">{error}</p> : <p aria-busy>Loading…</p>}</section>;
  if (!s.brand) return <BrandForm done={load} />;
  const b = s.brand, sum = (k: "clicks" | "orders" | "salesPaise") => s.daily.reduce((n, d) => n + d[k], 0), clicks = sum("clicks"), orders = sum("orders");
  return <><section className="band desk"><h1>{b.name}</h1>
    {b.status === "review" && <p className="note">We’re checking your startup. You can set up offers while you wait.</p>}{b.status === "suspended" && <p className="error">Your startup is hidden. Contact the Pehla team.</p>}
    {b.status === "approved" && b.fundsPaise <= 0 && <p className="error">You’re out of funds, so your offers are hidden. Ask the Pehla team to add a top-up.</p>}
    {error && <p role="alert" className="error">{error}</p>}
    <dl className="stats"><div><dt>Sales, last 30 days</dt><dd>{inr(sum("salesPaise"))}</dd></div><div><dt>Orders</dt><dd>{orders}</dd></div><div><dt>Clicks that became orders</dt><dd>{clicks ? `${((orders / clicks) * 100).toFixed(1)}%` : "None yet"}</dd></div><div><dt>Funds left</dt><dd>{inr(b.fundsPaise)}</dd></div></dl>
    <div className="charts"><DailyBars title="Clicks a day" noun="clicks" data={s.daily.map((d) => ({ day: d.day, n: d.clicks }))} /><DailyBars title="Orders a day" noun="orders" data={s.daily.map((d) => ({ day: d.day, n: d.orders }))} /></div></section>
    <section className="band"><div className="split"><h2>Offers</h2><button className="btn" onClick={() => setAdding(!adding)} aria-expanded={adding}>{adding ? "Close" : "New offer"}</button></div>
      {adding && <OfferForm site={b.websiteUrl} done={() => { setAdding(false); load(); }} />}
      {s.offers.length ? <ul className="rows">{s.offers.map((o) => <li key={o.id}><div><b>{o.title}</b><span>{STATUS[o.status]}. {o.clicks} clicks, {o.orders} orders, {inr(o.salesPaise)} in sales</span>
        <span className="meter" role="img" aria-label={`${inr(o.spentPaise)} of ${inr(o.budgetPaise)} budget used`}><i style={{ width: `${Math.min(100, (o.spentPaise / o.budgetPaise) * 100)}%` }} /></span><span>{inr(o.spentPaise)} of {inr(o.budgetPaise)} budget used</span></div>
        {(o.status === "live" || o.status === "paused") && <button className="btn small" onClick={() => run(api.setOfferStatus(o.id, o.status === "live" ? "paused" : "live"))}>{o.status === "live" ? "Pause" : "Resume"}</button>}</li>)}</ul>
        : !adding && <p>No offers yet. Create one and it goes live after a quick check.</p>}</section>
    <section className="band drop-admin"><div className="split"><h2>Drops</h2>{s.offers.some((o) => o.status === "live") && <button className="btn" onClick={() => setDropping(!dropping)} aria-expanded={dropping}>{dropping ? "Close" : "New drop"}</button>}</div>
      <p>A drop gives your first buyers a higher rate for a short time.</p>
      {dropping && <DropForm offers={s.offers.filter((o) => o.status === "live")} done={() => { setDropping(false); load(); }} />}
      {s.drops.length > 0 && <ul className="rows">{s.drops.map((d) => <li key={d.id}><div><b>{pct(d.bps)} back for {d.slots} buyers</b><span>{d.offerTitle}. {new Date(d.startsAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span></div><div><b>{d.orders} orders</b><span>{d.status === "review" ? "In review" : d.status === "rejected" ? "Not approved" : d.status === "cancelled" ? "Cancelled" : new Date(d.endsAt) < new Date() ? "Finished" : new Date(d.startsAt) > new Date() ? `${d.reminders} waiting for it` : `Live, ${d.slots - d.taken} places left`}</span></div></li>)}</ul>}</section>
    <section className="band connect"><h2>Connect your store</h2><p>When someone arrives from Pehla, their link carries <code>pehla_click</code>. Save it with the order, then have your server call us when they pay. The full guide is in <code>docs/INTEGRATION.md</code>.</p>
      <pre tabIndex={0}>{`const body = JSON.stringify({ clickId, orderId, amountPaise });
const ts = Math.floor(Date.now() / 1000).toString();
await fetch("https://YOUR-PEHLA-API/v1/orders", { method: "POST", body, headers: {
  "content-type": "application/json",
  "x-pehla-brand": "${b.id}",
  "x-pehla-timestamp": ts,
  "x-pehla-signature": createHmac("sha256", process.env.PEHLA_SECRET)
    .update(ts + "." + body).digest("hex"),
}});`}</pre>
      {secret ? <p className="note">Your secret, shown once: <code>{secret.secret}</code></p> : <button className="btn" onClick={() => { if (confirm("Create a new secret? Any existing one stops working right away.")) guard(api.rotateSecret).then(setSecret, (e) => setError(e.message)); }}>Create a secret</button>}</section></>;
}
