"use client";
import { inr, pct, type AdminQueue } from "@pehla/shared";
import { useCallback, useEffect, useState } from "react";
import { useRequireUser } from "@/components/user";
import { api } from "@/lib/api";
export default function Admin() {
  const user = useRequireUser(), [d, setD] = useState<AdminQueue>(), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const load = useCallback(() => api.adminQueue().then(setD, (e) => setError(e.message)), []);
  useEffect(() => { if (user) load(); }, [user, load]);
  const run = async (p: () => Promise<unknown>) => { setBusy(true); setError(""); try { await p(); await load(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  if (!d) return <section className="band"><h1>Admin</h1>{error ? <p role="alert" className="error">{error}</p> : <p>Loading…</p>}</section>;
  const settle = (id: string, amount: number, s: "paid" | "failed") => { const ref = prompt(s === "paid" ? `Bank reference for the ${inr(amount)} you sent` : "Why did it fail? The money goes back to their wallet."); if (ref) run(() => api.adminPayout(id, s, ref)); };
  const fund = (id: string, name: string) => { const a = +(prompt(`Rupees received from ${name}`) ?? 0), ref = a > 0 && prompt("Bank reference"); if (ref) run(() => api.adminFund(id, Math.round(a * 100), ref)); };
  return <section className="band"><h1>Admin</h1><p>Pehla has earned {inr(d.revenuePaise)} in released fees.</p>{error && <p role="alert" className="error">{error}</p>}
    <h2>Withdrawals to pay</h2>{d.payouts.length ? <ul className="rows">{d.payouts.map((p) => <li key={p.id}><div><b>{inr(p.amountPaise)} to {p.upi}</b><span>{p.email}</span></div><div className="acts"><button className="btn small" disabled={busy} onClick={() => settle(p.id, p.amountPaise, "paid")}>Mark paid</button><button className="btn small ghost" disabled={busy} onClick={() => settle(p.id, p.amountPaise, "failed")}>Failed</button></div></li>)}</ul> : <p>Nothing waiting.</p>}
    <h2>Offers to review</h2>{d.offers.length ? <ul className="rows">{d.offers.map((o) => <li key={o.id}><div><b>{o.brandName}: {o.title}</b><span>{pct(o.publicBps)} public, {pct(o.memberBps)} campus, {pct(o.sharerBps)} sharing, {inr(o.budgetPaise)} budget</span><span>{o.landingUrl}</span></div><div className="acts"><button className="btn small" disabled={busy} onClick={() => run(() => api.adminOffer(o.id, "live"))}>Approve</button><button className="btn small ghost" disabled={busy} onClick={() => run(() => api.adminOffer(o.id, "rejected"))}>Reject</button></div></li>)}</ul> : <p>Nothing waiting.</p>}
    <h2>Startups</h2><ul className="rows">{d.brands.map((b) => <li key={b.id}><div><b>{b.name}</b><span>{b.ownerEmail}, {b.status === "review" ? "waiting for review" : b.status}</span><span>{inr(b.fundsPaise)} in funds</span></div><div className="acts"><button className="btn small" disabled={busy} onClick={() => fund(b.id, b.name)}>Add funds</button>{b.status !== "approved" ? <button className="btn small" disabled={busy} onClick={() => run(() => api.adminBrand(b.id, "approved"))}>Approve</button> : <button className="btn small ghost" disabled={busy} onClick={() => confirm(`Hide ${b.name} and its offers?`) && run(() => api.adminBrand(b.id, "suspended"))}>Suspend</button>}</div></li>)}</ul></section>;
}
