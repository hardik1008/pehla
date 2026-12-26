"use client";
import { inr, type Conversion, type Visits, type Wallet } from "@pehla/shared";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useConfirm } from "@pehla/web-ui/confirm";
import { Trail } from "@/components/ui";
import { useRequireUser } from "@pehla/web-ui/user";
import { api } from "@pehla/web-ui/api";
const day = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
export default function WalletPage() {
  const user = useRequireUser(), guard = useConfirm();
  const [w, setW] = useState<Wallet>(), [v, setV] = useState<Visits>(), [error, setError] = useState(""), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false), [amount, setAmount] = useState(""), [upi, setUpi] = useState("");
  // One key per attempt: a retry after a lost connection can't withdraw twice.
  const key = useRef<string>(undefined);
  const load = useCallback(() => Promise.all([api.wallet().then(setW, (e) => setError(e.message)), api.visits().then(setV, () => {})]), []);
  useEffect(() => { if (user) load(); }, [user, load]);
  async function withdraw(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(""); setMsg("");
    key.current ??= crypto.randomUUID();
    try { const p = Math.round(+amount * 100); await guard(() => api.withdraw(p, upi, key.current!)); key.current = undefined; setMsg(`${inr(p)} is on its way to ${upi}.`); setAmount(""); await load(); }
    catch (x: any) { if (x.status >= 400 && x.status < 500) key.current = undefined; setError(x.message); } finally { setBusy(false); }
  }
  const change = (f: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => { key.current = undefined; f(e.target.value); };
  if (!w) return <section className="band"><h1>Wallet</h1>{error ? <p role="alert" className="error">{error}</p> : <p aria-busy>Loading your wallet…</p>}</section>;
  const can = w.availablePaise >= w.minPayoutPaise;
  return <><section className="band balance"><div><h1>Ready to withdraw</h1><p className="money" style={{ "--n": inr(w.availablePaise).length } as React.CSSProperties}>{inr(w.availablePaise)}</p><dl><div><dt>Waiting to unlock</dt><dd>{inr(w.pendingPaise)}</dd></div><div><dt>Earned so far</dt><dd>{inr(w.earnedPaise)}</dd></div></dl></div>
    <form onSubmit={withdraw}><label htmlFor="amt">Amount in rupees</label><input id="amt" type="number" inputMode="decimal" min={w.minPayoutPaise / 100} max={w.availablePaise / 100} step="0.01" required disabled={!can} value={amount} onChange={change(setAmount)} />
      <label htmlFor="upi">UPI ID</label><input id="upi" required disabled={!can} placeholder="name@bank" autoCapitalize="none" value={upi} onChange={change(setUpi)} />
      <button className="btn big" disabled={!can || busy}>{busy ? "Sending…" : "Withdraw"}</button>{!can && <p>You can withdraw once you have {inr(w.minPayoutPaise)}.</p>}
      {error && <p role="alert" className="error">{error}</p>}{msg && <p role="status">{msg}</p>}</form></section>
    <section className="band wallet"><div><h2>Your orders</h2>
      {w.conversions.length ? <ul className="rows">{w.conversions.map((c) => <Order key={c.id} c={c} reload={load} />)}</ul> : <div className="empty" style={{ margin: "16px 0 40px" }}><p>Your first cashback will show up here, usually within a day of ordering.</p><Link href="/" className="btn">Find something to buy</Link></div>}
      {w.payouts.length > 0 && <><h2>Withdrawals</h2><ul className="rows">{w.payouts.map((p) => <li key={p.id}><div><b>{p.upi}</b><span>{day(p.createdAt)}</span></div><div><b>{inr(p.amountPaise)}</b><span>{{ requested: "Processing", paid: "Paid", failed: "Failed, money returned" }[p.status]}</span></div></li>)}</ul></>}</div>
      {v && <Missing v={v} reload={load} />}</section></>;
}
function Order({ c, reload }: { c: Conversion; reload: () => void }) {
  const waiting = new Date(c.confirmAt) > new Date(), state = c.status === "pending" ? (waiting ? `Unlocks ${day(c.confirmAt)}` : "Unlocking soon") : c.status === "confirmed" ? "Unlocked" : "Order returned", status = c.checking ? "Our team is checking" : state;
  return <li className="order"><details><summary><span><b>{c.brandName}</b>{c.role === "sharer" ? "A friend bought through your link" : `You spent ${inr(c.amountPaise)}`}</span><span className={c.status}><b>{inr(c.rewardPaise)}</b>{status}</span></summary>
    <Trail steps={[{ what: c.role === "sharer" ? "Your friend visited the store" : "You visited the store", when: day(c.clickedAt), state: "done" }, { what: c.orderRef ? `The store reported order ${c.orderRef}` : "The store reported the order", when: day(c.createdAt), state: "done" },
      ...(c.refundedPaise ? [{ what: `${inr(c.refundedPaise)} was refunded, so your cashback changed`, when: "", state: "done" as const }] : []),
      ...(c.status === "reversed" ? [{ what: "The order was returned", when: "", state: "off" as const }] : [{ what: c.status === "confirmed" ? "The return window closed" : "The return window closes", when: day(c.confirmAt), state: waiting ? undefined : "done" as const }, { what: "Ready to send to your UPI", when: "", state: c.status === "confirmed" ? "done" as const : undefined }])]} />{c.canDispute && <Dispute c={c} reload={reload} />}</details></li>;
}
/** A chat seller types orders in by hand, so the shopper can ask for a second look. */
function Dispute({ c, reload }: { c: Conversion; reload: () => void }) {
  const back = c.status === "reversed", [open, setOpen] = useState(false), [amt, setAmt] = useState(""), [note, setNote] = useState(""), [pay, setPay] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  if (!open) return <button className="btn small ghost" style={{ marginBottom: 20 }} onClick={() => setOpen(true)}>{back ? "I didn’t return it" : "The amount is too low"}</button>;
  return <form className="report" style={{ textAlign: "left", marginBottom: 24 }} onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(""); try { await api.disputeOrder(c.id, { ...(back ? {} : { amountPaise: Math.round(+amt * 100) }), note, paymentRef: pay.trim() || undefined }); reload(); } catch (x) { setError((x as Error).message); setBusy(false); } }}>
    <p>Our team will check with you and the seller. Their answer is final.</p>
    {!back && <><label htmlFor={`a-${c.id}`}>What you paid, without delivery (₹)</label><input id={`a-${c.id}`} type="number" inputMode="decimal" required min="1" step="0.01" value={amt} onChange={(e) => setAmt(e.target.value)} /></>}
    <label htmlFor={`n-${c.id}`}>What happened?</label><input id={`n-${c.id}`} required minLength={5} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
    <label htmlFor={`p-${c.id}`}>UPI reference, if you have it</label><input id={`p-${c.id}`} maxLength={40} autoComplete="off" value={pay} onChange={(e) => setPay(e.target.value)} />
    {error && <p role="alert" className="error">{error}</p>}<div className="acts"><button type="button" className="btn small ghost" onClick={() => setOpen(false)}>Cancel</button><button className="btn small" disabled={busy}>Ask us to check</button></div></form>;
}
const REPORT = { open: "Waiting for the startup", approved: "Approved", declined: "Declined", escalated: "Our team is checking", closed: "Closed" };
function Missing({ v, reload }: { v: Visits; reload: () => void }) {
  const [at, setAt] = useState<string>(), [ref, setRef] = useState(""), [pay, setPay] = useState(""), [amt, setAmt] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setError(""); try { await f(); setAt(undefined); setRef(""); setPay(""); setAmt(""); reload(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const chats = v.visits.filter((x) => x.code), stores = v.visits.filter((x) => !x.code), open = (id?: string) => { setError(""); setRef(""); setPay(""); setAmt(""); setAt(id); };
  const row = (x: Visits["visits"][number]) => <li key={x.clickId} style={at === x.clickId ? { display: "block" } : undefined}><div><b>{x.brandName}</b><span>{x.code ? `Your code ${x.code}, ${day(x.at)}` : `Visited ${day(x.at)}`}</span></div>
    {at === x.clickId ? <form className="report" style={{ textAlign: "left", marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); run(() => api.reportMissing({ clickId: x.clickId, amountPaise: Math.round(+amt * 100), ...(x.code ? { paymentRef: pay.trim() || undefined } : { orderRef: ref }) })); }}>
      {!x.code && <><label htmlFor="ref">Order number</label><input id="ref" required autoFocus maxLength={100} value={ref} onChange={(e) => setRef(e.target.value)} /></>}
      <label htmlFor="spent">What you paid, without delivery (₹)</label><input id="spent" type="number" inputMode="decimal" required autoFocus={!!x.code} min="1" step="0.01" value={amt} onChange={(e) => setAmt(e.target.value)} />
      {x.code && <><label htmlFor="pay">UPI reference, if you have it</label><input id="pay" maxLength={40} autoComplete="off" value={pay} onChange={(e) => setPay(e.target.value)} /></>}
      <div className="acts"><button type="button" className="btn small ghost" onClick={() => open()}>Cancel</button><button className="btn small" disabled={busy}>{x.code ? "Tell the seller" : "Report it"}</button></div></form>
      : <button className={`btn small ${x.code ? "" : "ghost"}`} onClick={() => open(x.clickId)}>{x.code ? "I paid" : "Report"}</button>}</li>;
  return <aside>{chats.length > 0 && <><h2>Bought in a chat?</h2><p>Tell us what you paid. The seller has 72 hours to say yes or no, or we approve your cashback.</p><ul className="rows" style={{ marginBottom: 36 }}>{chats.map(row)}</ul></>}<h2>Is an order missing?</h2><p>Orders usually show up within a day. If yours didn’t, pick the store you visited. It has 72 hours to answer, or we approve your cashback.</p>
    {error && <p role="alert" className="error">{error}</p>}
    {v.reports.length > 0 && <ul className="rows">{v.reports.map((r) => <li key={r.id}><div><b>{r.brandName}, {inr(r.amountPaise)}</b><span>{REPORT[r.status]}{r.status === "open" && `, until ${new Date(r.decideBy).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`}{r.auto && ", because they didn’t answer in time"}{r.reason && `: ${r.reason}`}</span></div>{r.status === "declined" && <button className="btn small ghost" disabled={busy} onClick={() => run(() => api.escalateMissing(r.id))}>Ask us to check</button>}</li>)}</ul>}
    {stores.length ? <ul className="rows">{stores.map(row)}</ul> : !v.reports.length && !chats.length && <p className="soft">Stores you visit in the next 30 days will be listed here.</p>}</aside>;
}
