"use client";
import { gives, inr, pct } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import Link from "next/link";
import { useState } from "react";
import { Promote } from "./funds";
import { useBusiness } from "./shell";
const STATUS = { draft: ["Draft", ""], archived: ["Put away", ""], review: ["Being checked", "wait"], live: ["Live", "good"], paused: ["Paused", ""], rejected: ["Not approved", "bad"] } as const;
const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
const when = (s: string) => new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
export function Offers() {
  const { s, reload } = useBusiness(), [error, setError] = useState(""), [busy, setBusy] = useState(false), live = s.offers.filter((o) => o.status === "live");
  const [old, setOld] = useState(false), [sure, setSure] = useState<string>(), shown = s.offers.filter((o) => old || o.status !== "archived"), put = s.offers.length - s.offers.filter((o) => o.status !== "archived").length;
  const turn = async (id: string, to: "live" | "paused" | "archived") => { setBusy(true); setError(""); try { await api.setOfferStatus(id, to); await reload(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  return <><div className="head"><h1>Offers</h1><Link className="btn" href="/offers/new">New offer</Link></div>{error && <p role="alert" className="error">{error}</p>}
    <section className="panel">{put > 0 && <label className="agree"><input type="checkbox" checked={old} onChange={(e) => setOld(e.target.checked)} /><span>Show {put === 1 ? "the one" : `the ${put}`} you put away</span></label>}{shown.length ? <ul className="rows">{shown.map((o) => <li key={o.id}><div><b>{o.title}</b> <i className={`tag ${STATUS[o.status][1]}`} style={{ fontStyle: "normal", marginLeft: 6 }}>{STATUS[o.status][0]}</i>
        {o.reason && o.status === "rejected" && <span className="error">Our team said: {o.reason}</span>}{o.startsAt && Date.parse(o.startsAt) > Date.now() && <span>Starts {when(o.startsAt)}</span>}<span>{gives(o, "cash")}{o.minOrderPaise > 0 && ` on ${inr(o.minOrderPaise)} or more`}{o.productIds.length > 0 && `, on ${count(o.productIds.length, "item")}`}{!o.flatPaise && o.memberBps > o.publicBps && `, ${pct(o.memberBps)} on campus`}. {count(o.clicks, "visit")}, {count(o.orders, "order")}, {inr(o.salesPaise)} in sales</span>
        <span className="meter" role="img" aria-label={`${inr(o.spentPaise)} of ${inr(o.budgetPaise)} budget used`}><i style={{ width: `${Math.min(100, (o.spentPaise / o.budgetPaise) * 100)}%` }} /></span><span>{inr(o.spentPaise)} of {inr(o.budgetPaise)} budget used</span></div>
        <div className="acts"><Link className="btn small ghost" href={`/offers/${o.id}`} aria-label={`Change ${o.title}`}>Change</Link>{(o.status === "live" || o.status === "paused") && <button className="btn small ghost" disabled={busy} onClick={() => turn(o.id, o.status === "live" ? "paused" : "live")}>{o.status === "live" ? "Pause" : "Resume"}</button>}{o.status !== "archived" && (sure === o.id ? <button className="btn small" autoFocus disabled={busy} onBlur={() => setSure(undefined)} onClick={() => turn(o.id, "archived")}>Yes, put it away</button> : <button className="link" aria-label={`Put away ${o.title}`} onClick={() => setSure(o.id)}>Put away</button>)}</div></li>)}</ul>
      : <div className="empty"><h2>No offers yet</h2><p>An offer says how much cashback your buyers get. Shoppers find you through it, and it goes live after a quick check.</p><Link className="btn" href="/offers/new">Create your first offer</Link></div>}</section>
    {live.length > 0 && <section className="panel"><div className="split"><h2>Drops</h2><Link className="btn small" href="/offers/drop">New drop</Link></div><p>A drop gives your first buyers a higher rate for a short time.</p>
      {s.drops.length > 0 && <ul className="rows">{s.drops.map((d) => <li key={d.id}><div><b>{pct(d.bps)} back for {d.slots} buyers</b><span>{d.offerTitle}. {when(d.startsAt)}</span></div><div><b>{count(d.orders, "order")}</b><span>{d.status === "review" ? "Being checked" : d.status === "rejected" ? `Not approved${d.reason ? `: ${d.reason}` : ""}` : d.status === "cancelled" ? "Cancelled" : new Date(d.endsAt) < new Date() ? "Finished" : new Date(d.startsAt) > new Date() ? `${d.reminders} waiting for it` : `Live, ${d.slots - d.taken} places left`}</span></div></li>)}</ul>}</section>}
    {live.length > 0 && s.brand.status === "approved" && s.pricing.promoPlaces > 0 && <section className="panel"><Promote s={s} offers={live} reload={reload} /></section>}</>;
}
