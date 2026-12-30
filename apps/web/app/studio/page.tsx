"use client";
import { inr, pct, type Connection, type Studio } from "@cashvapas/shared";
import { useCallback, useEffect, useState } from "react";
import { useRequireUser } from "@cashvapas/web-ui/user";
import { api } from "@cashvapas/web-ui/api";
import { Bars } from "@cashvapas/web-ui/bars";
import { ConnectStore } from "./connect";
import { BrandForm, DropForm, OfferForm } from "./forms";
import { Funds, Promote } from "./funds";
import { Orders } from "./orders";
import { PageTab } from "./page-tab";
const TABS = [["overview", "Overview"], ["orders", "Orders"], ["offers", "Offers and drops"], ["store", "Store connection"], ["page", "Your page"]] as const;
type Tab = (typeof TABS)[number][0];
const short = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const STATUS = { review: "In review", live: "Live", paused: "Paused", rejected: "Not approved" };
export default function StudioPage() {
  const user = useRequireUser(), [s, setS] = useState<Studio>(), [error, setError] = useState(""), [adding, setAdding] = useState(false), [dropping, setDropping] = useState(false), [link, setLink] = useState<Connection | null>(), [tab, setTab] = useState<Tab>("overview");
  const load = useCallback(() => Promise.all([api.studio().then(setS, (e) => setError(e.message)), api.connection().then((c) => setLink(c.connection), () => {})]), []);
  useEffect(() => { const read = () => { const t = location.hash.slice(1); if (TABS.some(([id]) => id === t)) setTab(t as Tab); }; read(); addEventListener("hashchange", read); return () => removeEventListener("hashchange", read); }, []);
  useEffect(() => { if (user) load(); }, [user, load]);
  const go = (t: Tab) => { setTab(t); history.replaceState(null, "", `#${t}`); };
  const run = (p: Promise<unknown>) => { setError(""); return p.then(load, (e) => setError(e.message)); };
  if (!s) return <section className="band"><h1>Studio</h1>{error ? <p role="alert" className="error">{error}</p> : <p aria-busy>Loading…</p>}</section>;
  if (!s.brand) return <BrandForm done={() => { go("store"); load(); }} />;
  const b = s.brand, sum = (k: "clicks" | "orders" | "salesPaise") => s.daily.reduce((n, d) => n + d[k], 0), clicks = sum("clicks"), orders = sum("orders");
  const bad = !link || link.status !== "live";
  return <section className="band studio"><div className="subnav" role="navigation" aria-label="Studio">{TABS.map(([id, name]) => <button key={id} aria-current={tab === id ? "page" : undefined} onClick={() => go(id)}>{name}{id === "store" && bad && <i className="dot" role="img" aria-label="needs attention" />}{id === "orders" && s.missing > 0 && <b className="count" aria-label={`${s.missing} to answer`}>{s.missing}</b>}</button>)}</div>
    {tab === "overview" && <h1>{b.name}</h1>}
    {b.status === "review" && <p className="note" style={{ margin: "14px 0" }}>We’re checking your startup. You can connect your store and set up offers while you wait.</p>}{b.status === "suspended" && <p className="error">Your startup is hidden. Contact the Cashvapas team.</p>}
    {b.status === "approved" && b.fundsPaise <= 0 && <p className="error">You’re out of funds, so your offers are hidden. Add money to show them again.</p>}
    {bad && tab !== "store" && link !== undefined && <p className="note" style={{ margin: "14px 0" }}>{link?.status === "failing" ? link.problem : "Shoppers can’t see you until your store is connected."} <button className="link" style={{ padding: 0, minHeight: 0 }} onClick={() => go("store")}>{link ? "Finish connecting" : "Connect it"}</button></p>}
    {error && <p role="alert" className="error">{error}</p>}
    {tab === "overview" && <div style={{ display: "grid", gap: 26, marginTop: 24 }}><dl className="stats"><div><dt>Sales, last 30 days</dt><dd>{inr(sum("salesPaise"))}</dd></div><div><dt>Orders</dt><dd>{orders}</dd></div><div><dt>Visits that became orders</dt><dd>{clicks ? `${((orders / clicks) * 100).toFixed(1)}%` : "None yet"}</dd></div><div><dt>Funds left</dt><dd>{inr(b.fundsPaise)}</dd></div></dl>
      <div className="charts tinted"><Bars title="Visits a day" noun="visits" data={s.daily.map((d) => ({ label: short(d.day), n: d.clicks }))} /><Bars title="Orders a day" noun="orders" data={s.daily.map((d) => ({ label: short(d.day), n: d.orders }))} /></div><Funds s={s} reload={load} /></div>}
    {tab === "orders" && <Orders manual={link?.method === "manual"} changed={load} />}{tab === "store" && <ConnectStore brandId={b.id} changed={load} />}{tab === "page" && <PageTab b={b} reload={load} />}
    {tab === "offers" && <><div className="split"><h2>Offers</h2><button className="btn" onClick={() => setAdding(!adding)} aria-expanded={adding}>{adding ? "Close" : "New offer"}</button></div>
      {adding && <OfferForm feeBps={s.pricing.feeBps} site={b.websiteUrl} done={() => { setAdding(false); load(); }} />}
      {s.offers.length ? <ul className="rows">{s.offers.map((o) => <li key={o.id}><div><b>{o.title}</b><span>{STATUS[o.status]}. {o.clicks} clicks, {o.orders} orders, {inr(o.salesPaise)} in sales</span>
        <span className="meter" role="img" aria-label={`${inr(o.spentPaise)} of ${inr(o.budgetPaise)} budget used`}><i style={{ width: `${Math.min(100, (o.spentPaise / o.budgetPaise) * 100)}%` }} /></span><span>{inr(o.spentPaise)} of {inr(o.budgetPaise)} budget used</span></div>
        {(o.status === "live" || o.status === "paused") && <button className="btn small" onClick={() => run(api.setOfferStatus(o.id, o.status === "live" ? "paused" : "live"))}>{o.status === "live" ? "Pause" : "Resume"}</button>}</li>)}</ul>
        : !adding && <p>No offers yet. Create one and it goes live after a quick check.</p>}
    <div className="split" style={{ marginTop: 48 }}><h2>Drops</h2>{s.offers.some((o) => o.status === "live") && <button className="btn" onClick={() => setDropping(!dropping)} aria-expanded={dropping}>{dropping ? "Close" : "New drop"}</button>}</div>
      <p>A drop gives your first buyers a higher rate for a short time.</p>
      {dropping && <DropForm feeBps={s.pricing.feeBps} offers={s.offers.filter((o) => o.status === "live")} done={() => { setDropping(false); load(); }} />}
      {s.drops.length > 0 && <ul className="rows">{s.drops.map((d) => <li key={d.id}><div><b>{pct(d.bps)} back for {d.slots} buyers</b><span>{d.offerTitle}. {new Date(d.startsAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span></div><div><b>{d.orders} orders</b><span>{d.status === "review" ? "In review" : d.status === "rejected" ? "Not approved" : d.status === "cancelled" ? "Cancelled" : new Date(d.endsAt) < new Date() ? "Finished" : new Date(d.startsAt) > new Date() ? `${d.reminders} waiting for it` : `Live, ${d.slots - d.taken} places left`}</span></div></li>)}</ul>}
      {s.offers.some((o) => o.status === "live") && b.status === "approved" && <Promote s={s} offers={s.offers.filter((o) => o.status === "live")} reload={load} />}</>}</section>;
}
