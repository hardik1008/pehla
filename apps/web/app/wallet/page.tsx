"use client";
import { inr, type Wallet } from "@pehla/shared";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRequireUser, useUser } from "@/components/user";
import { api } from "@/lib/api";
const day = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
export default function WalletPage() {
  const user = useRequireUser(), { setUser } = useUser();
  const [w, setW] = useState<Wallet>(), [error, setError] = useState(""), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false), [amount, setAmount] = useState(""), [upi, setUpi] = useState("");
  // One key per attempt: a retry after a lost connection can't withdraw twice.
  const key = useRef<string>(undefined);
  const load = useCallback(() => api.wallet().then(setW, (e) => setError(e.message)), []);
  useEffect(() => { if (user) load(); }, [user, load]);
  async function withdraw(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(""); setMsg("");
    key.current ??= crypto.randomUUID();
    try { const p = Math.round(+amount * 100); await api.withdraw(p, upi, key.current); key.current = undefined; setMsg(`${inr(p)} is on its way to ${upi}.`); setAmount(""); await load(); }
    catch (x: any) { if (x.status >= 400 && x.status < 500) key.current = undefined; setError(x.message); } finally { setBusy(false); }
  }
  const change = (f: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => { key.current = undefined; f(e.target.value); };
  if (!w) return <section className="band"><h1>Wallet</h1>{error ? <p role="alert" className="error">{error}</p> : <p aria-busy>Loading your wallet…</p>}</section>;
  const can = w.availablePaise >= w.minPayoutPaise;
  return <><section className="band balance"><div><h1>Ready to withdraw</h1><p className="money">{inr(w.availablePaise)}</p><p>{inr(w.pendingPaise)} more unlocks when return windows close.</p></div>
    <form onSubmit={withdraw}><label htmlFor="amt">Amount in rupees</label><input id="amt" type="number" inputMode="decimal" min={w.minPayoutPaise / 100} max={w.availablePaise / 100} step="0.01" required disabled={!can} value={amount} onChange={change(setAmount)} />
      <label htmlFor="upi">UPI ID</label><input id="upi" required disabled={!can} placeholder="name@bank" autoCapitalize="none" value={upi} onChange={change(setUpi)} />
      <button className="btn big" disabled={!can || busy}>{busy ? "Sending…" : "Withdraw"}</button>{!can && <p>You can withdraw once you have {inr(w.minPayoutPaise)}.</p>}
      {error && <p role="alert" className="error">{error}</p>}{msg && <p role="status">{msg}</p>}</form></section>
    <section className="band"><h2>Your cashback</h2>
      {w.conversions.length ? <ul className="rows">{w.conversions.map((c) => <li key={c.id}><div><b>{c.brandName}</b><span>{c.role === "sharer" ? "A friend bought through your link" : `You spent ${inr(c.amountPaise)} on ${day(c.createdAt)}`}</span></div>
        <div className={c.status}><b>{inr(c.rewardPaise)}</b><span>{c.status === "pending" ? (new Date(c.confirmAt) > new Date() ? `Unlocks ${day(c.confirmAt)}` : "Unlocking soon") : c.status === "confirmed" ? "Unlocked" : "Order returned"}</span></div></li>)}</ul>
        : <div className="empty"><p>Your first cashback will show up here, usually within a day of ordering.</p><Link href="/" className="btn">Find something to buy</Link></div>}
      {w.payouts.length > 0 && <><h2>Withdrawals</h2><ul className="rows">{w.payouts.map((p) => <li key={p.id}><div><b>{p.upi}</b><span>{day(p.createdAt)}</span></div><div className={p.status === "failed" ? "reversed" : ""}><b>{inr(p.amountPaise)}</b><span>{{ requested: "Processing", paid: "Paid", failed: "Failed, money returned" }[p.status]}</span></div></li>)}</ul></>}
      <p><button className="link" onClick={async () => { await api.logout().catch(() => {}); setUser(null); }}>Sign out of {user?.email}</button></p></section></>;
}
