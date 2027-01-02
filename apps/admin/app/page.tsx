"use client";
import { inr, type Business } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { Bars } from "@cashvapas/web-ui/bars";
import Link from "next/link";
import { useEffect, useState } from "react";
import { when } from "@/components/bits";
import { byHand, useDesk, waiting } from "@/components/shell";
const week = (s: string) => new Date(`${s}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const share = (a: number, b: number) => b ? `${Math.round((a / b) * 100)}%` : "None yet";
export default function Overview() {
  const { d, busy, run, can } = useDesk(), reports = can("reports"), [b, setB] = useState<Business>(), [error, setError] = useState(""), n = waiting(d);
  useEffect(() => { if (reports) api.business().then(setB, (e) => setError(e.message)); }, [reports]);
  const failing = d.brands.filter((x) => x.connection === "failing"), hand = byHand(d), owed = hand.reduce((s, p) => s + p.amountPaise, 0), todo = n + d.tickets + d.approvals + hand.length + failing.length + d.deadDeliveries > 0;
  return <>{d.alerts.length > 0 && <section className="alarm" aria-label="Problems"><h2>{d.alerts.length === 1 ? "One problem" : `${d.alerts.length} problems`}</h2><ul className="rows">{d.alerts.map((a) => <li key={a.key}><div><b>{a.title}</b><span>{a.detail}</span><span>{a.times > 1 ? `${a.times} times, last ${when(a.lastAt)}` : when(a.lastAt)}</span></div><button className="btn small ghost" disabled={busy} onClick={() => run(() => api.resolveAlert(a.key))}>Solved</button></li>)}</ul></section>}<h1>{reports ? "Last 30 days" : "Overview"}</h1>{error && <p role="alert" className="error">{error}</p>}
    {b && <><dl className="stats"><div><dt>Sales through Cashvapas</dt><dd>{inr(b.salesPaise)}</dd><p className="sub">{b.orders} orders</p></div><div><dt>Our fees</dt><dd>{inr(b.feesPaise)}</dd>{can("money") && <p className="sub">{inr(d.revenuePaise)} released so far</p>}</div><div><dt>Buyers</dt><dd>{b.buyers}</dd><p className="sub">{share(b.repeatBuyers, b.buyersEver)} of all buyers came back</p></div><div><dt>Tracked automatically</dt><dd>{share(b.tracked, b.orders)}</dd><p className="sub">Orders nobody had to report</p></div></dl>
      <div className="charts tinted"><Bars title="Sales a week" noun="Sales" money data={b.weeks.map((w) => ({ label: week(w.week), n: w.salesPaise }))} /><Bars title="Buyers a week" noun="buyers" data={b.weeks.map((w) => ({ label: week(w.week), n: w.buyers }))} /></div></>}
    <h2>Needs you</h2>{todo ? <ul className="rows">
      {n > 0 && <li><div><b>{n} to review</b><span>Startups, offers, drops and missing orders</span></div><Link className="btn small" href="/queue">Review</Link></li>}
      {hand.length > 0 && <li><div><b>{inr(owed)} waiting for you</b><span>{hand.length} {hand.length === 1 ? "withdrawal" : "withdrawals"}</span></div><Link className="btn small" href="/payouts">Look</Link></li>}
      {d.approvals > 0 && <li><div><b>{d.approvals} {d.approvals === 1 ? "payment" : "payments"} to approve</b><span>Large payments, and startups taking money out</span></div><Link className="btn small" href="/approvals">Look</Link></li>}
      {d.tickets > 0 && <li><div><b>{d.tickets} {d.tickets === 1 ? "message" : "messages"} to answer</b><span>From shoppers and founders</span></div><Link className="btn small" href="/support">Answer</Link></li>}
      {failing.map((x) => <li key={x.id}><div><b>{x.name} is hidden</b><span>{x.problem}</span></div><Link className="btn small ghost" href={`/stores/${x.id}`}>Open</Link></li>)}
      {d.deadDeliveries > 0 && <li><div><b>{d.deadDeliveries} messages weren’t delivered</b><span>We tried eight times. Check the email, WhatsApp and push settings.</span></div></li>}</ul> : <p>Nothing right now.</p>}
    {b && <p className="soft" style={{ marginTop: 30 }}>{b.people.toLocaleString("en-IN")} people and {b.storesLive} live stores.</p>}</>;
}
