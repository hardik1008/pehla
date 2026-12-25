"use client";
import { inr, type Business } from "@pehla/shared";
import { api } from "@pehla/web-ui/api";
import { Bars } from "@pehla/web-ui/bars";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useDesk, waiting } from "@/components/shell";
const week = (s: string) => new Date(`${s}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const share = (a: number, b: number) => b ? `${Math.round((a / b) * 100)}%` : "None yet";
export default function Overview() {
  const { d } = useDesk(), [b, setB] = useState<Business>(), [error, setError] = useState(""), n = waiting(d);
  useEffect(() => { api.business().then(setB, (e) => setError(e.message)); }, []);
  const failing = d.brands.filter((x) => x.connection === "failing"), owed = d.payouts.reduce((s, p) => s + p.amountPaise, 0), todo = n + d.payouts.length + failing.length + d.deadDeliveries > 0;
  return <><h1>Last 30 days</h1>{error && <p role="alert" className="error">{error}</p>}
    {b && <><dl className="stats"><div><dt>Sales through Pehla</dt><dd>{inr(b.salesPaise)}</dd><p className="sub">{b.orders} orders</p></div><div><dt>Our fees</dt><dd>{inr(b.feesPaise)}</dd><p className="sub">{inr(d.revenuePaise)} released so far</p></div><div><dt>Buyers</dt><dd>{b.buyers}</dd><p className="sub">{share(b.repeatBuyers, b.buyersEver)} of all buyers came back</p></div><div><dt>Tracked by themselves</dt><dd>{share(b.tracked, b.orders)}</dd><p className="sub">The rest were reported missing</p></div></dl>
      <div className="charts tinted"><Bars title="Sales a week" noun="Sales" money data={b.weeks.map((w) => ({ label: week(w.week), n: w.salesPaise }))} /><Bars title="Buyers a week" noun="buyers" data={b.weeks.map((w) => ({ label: week(w.week), n: w.buyers }))} /></div></>}
    <h2>Needs you</h2>{todo ? <ul className="rows">
      {n > 0 && <li><div><b>{n} to review</b><span>Startups, offers, drops and missing orders</span></div><Link className="btn small" href="/queue">Review</Link></li>}
      {d.payouts.length > 0 && <li><div><b>{inr(owed)} to pay out</b><span>{d.payouts.length} {d.payouts.length === 1 ? "withdrawal" : "withdrawals"}</span></div><Link className="btn small" href="/payouts">Pay</Link></li>}
      {failing.map((x) => <li key={x.id}><div><b>{x.name} is hidden</b><span>{x.problem}</span></div><Link className="btn small ghost" href={`/stores/${x.id}`}>Open</Link></li>)}
      {d.deadDeliveries > 0 && <li><div><b>{d.deadDeliveries} messages weren’t delivered</b><span>We tried eight times. Check the email, WhatsApp and push settings.</span></div></li>}</ul> : <p>Nothing right now.</p>}
    {b && <p className="soft" style={{ marginTop: 30 }}>{b.people.toLocaleString("en-IN")} people and {b.storesLive} live stores.</p>}</>;
}
