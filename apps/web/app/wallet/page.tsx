"use client";
import { GIFT_CARDS, GIFT_STEP, inr, points, worth, type Conversion, type MyPlaceOrder, type Visits, type Wallet } from "@cashvapas/shared";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useConfirm } from "@cashvapas/web-ui/confirm";
import { Ask } from "@/components/ask";
import { StallRows, stillOpen } from "@/components/stall";
import { Trail } from "@/components/ui";
import { useRequireUser } from "@cashvapas/web-ui/user";
import { api } from "@cashvapas/web-ui/api";
const day = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
export default function WalletPage() {
  const user = useRequireUser(), guard = useConfirm();
  const [w, setW] = useState<Wallet>(), [v, setV] = useState<Visits>(), [stall, setStall] = useState<MyPlaceOrder[]>([]), [show, setShow] = useState<"all" | Conversion["status"]>("all"), [error, setError] = useState(""), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false), [amount, setAmount] = useState(""), [upi, setUpi] = useState("");
  // One key per attempt: a retry after a lost connection can't withdraw twice.
  const key = useRef<string>(undefined);
  const load = useCallback(() => Promise.all([api.wallet().then(setW, (e) => setError(e.message)), api.visits().then(setV, () => {}), api.myPlaceOrders().then((r) => setStall(r.orders), () => {})]), []);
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
  return <><section className="band balance"><div><h1>Ready to withdraw</h1><p className="money" style={{ "--n": inr(w.availablePaise).length } as React.CSSProperties}>{inr(w.availablePaise)}</p><dl><div><dt>On its way</dt><dd>{inr(w.pendingPaise)}</dd></div><div><dt>Earned so far</dt><dd>{inr(w.earnedPaise)}</dd></div>{w.redeemedPaise > 0 && <div><dt>Sent to you</dt><dd>{inr(w.redeemedPaise)}</dd></div>}{w.disputedPaise > 0 && <div><dt>Being checked</dt><dd>{inr(w.disputedPaise)}</dd></div>}{w.reversedPaise > 0 && <div><dt>Cancelled with returns</dt><dd>{inr(w.reversedPaise)}</dd></div>}</dl><p className="soft fineprint">Your cashback doesn’t expire.</p></div>
    <form onSubmit={withdraw}><label htmlFor="amt">Amount in rupees</label><input id="amt" type="number" inputMode="decimal" min={w.minPayoutPaise / 100} max={w.availablePaise / 100} step="0.01" required disabled={!can} value={amount} onChange={change(setAmount)} />
      <label htmlFor="upi">UPI ID</label><input id="upi" required disabled={!can} placeholder="name@bank" autoCapitalize="none" value={upi} onChange={change(setUpi)} />
      <button className="btn big" disabled={!can || busy}>{busy ? "Sending…" : "Withdraw"}</button>{!can && <p>You can withdraw once you have {inr(w.minPayoutPaise)}.</p>}
      {error && <p role="alert" className="error">{error}</p>}{msg && <p role="status">{msg}</p>}</form></section>
    {(w.points.availablePaise + w.points.pendingPaise > 0 || w.points.gifts.length > 0) && <Points w={w} reload={load} />}
    <section className="band wallet"><div>{stall.some(stillOpen) && <><h2>At a stall</h2><StallRows orders={stall.filter(stillOpen)} /></>}<div className="headrow"><h2>Your orders</h2>{stall.length > 0 && <Link href="/orders">See all your orders</Link>}</div>
      {w.conversions.length > 0 && <div className="picks" role="group" aria-label="Show">{SHOW.filter(([id]) => id === "all" || w.conversions.some((c) => c.status === id)).map(([id, name]) => <button key={id} aria-pressed={show === id} onClick={() => setShow(id)}>{name}</button>)}</div>}
      {w.conversions.length ? <ul className="rows">{w.conversions.filter((c) => show === "all" || c.status === show).map((c) => <Order key={c.id} c={c} reload={load} />)}</ul> : <div className="empty" style={{ margin: "16px 0 40px" }}><p>You haven’t bought anything yet. Your first cashback shows up here, usually within a day of ordering.</p><Link href="/explore" className="btn">Explore startups</Link></div>}
      {w.payouts.length > 0 && <><h2 id="withdrawals">Withdrawals</h2><ul className="rows">{w.payouts.map((p) => <li key={p.id} className="withhelp"><div><b>{p.upi}</b><span>{day(p.createdAt)}</span></div><div><b>{inr(p.amountPaise)}</b><span>{{ requested: "Processing", paid: "Paid", failed: "Failed, money returned" }[p.status]}</span></div><Ask topic="withdrawal" payoutId={p.id} label="Get help" /></li>)}</ul></>}</div>
      {v && <Missing v={v} reload={load} />}</section></>;
}
const SHOW = [["all", "All"], ["pending", "On its way"], ["confirmed", "Ready"], ["reversed", "Returned"]] as const;
/** Points from stores that don't allow cash. A person buys each gift card, so it isn't instant. */
function Points({ w, reload }: { w: Wallet; reload: () => void }) {
  const guard = useConfirm(), p = w.points, most = Math.floor(p.availablePaise / GIFT_STEP), [shop, setShop] = useState<string>(GIFT_CARDS[0]), [n, setN] = useState("1"), [busy, setBusy] = useState(false), [error, setError] = useState(""), [msg, setMsg] = useState(""), [codes, setCodes] = useState<Record<string, string>>({});
  const key = useRef<string>(undefined), pick = (f: (v: string) => void) => (e: React.ChangeEvent<HTMLSelectElement>) => { key.current = undefined; f(e.target.value); };
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setError(""); setMsg(""); try { await guard(f); } catch (x: any) { if (x.status >= 400 && x.status < 500) key.current = undefined; setError(x.message); } finally { setBusy(false); } };
  const ask = (e: React.FormEvent) => { e.preventDefault(); key.current ??= crypto.randomUUID(); run(async () => { await api.requestGift(+n * GIFT_STEP, shop, key.current!); key.current = undefined; setN("1"); setMsg(`Asked for. We’ll tell you when your ${shop} gift card is ready.`); reload(); }); };
  return <section className="band balance points"><div><h2>Your points</h2><p className="count3">{points(p.availablePaise)}</p><p className="soft">{p.pendingPaise > 0 && `${points(p.pendingPaise)} waiting to unlock. `}One point is worth one rupee on a gift card. Points can’t be sent to your UPI.</p>
      {p.gifts.length > 0 && <ul className="rows" style={{ marginTop: 14 }}>{p.gifts.map((g) => <li key={g.id}><div><b>{g.shop}, {inr(g.amountPaise)}</b><span>{codes[g.id] ? <b className="code2">{codes[g.id]}</b> : { requested: "We’re getting it for you", sent: "Ready", failed: "Not available, points returned" }[g.status]}</span></div>{g.status === "sent" && !codes[g.id] && <button className="btn small ghost" disabled={busy} onClick={() => run(async () => { const { code } = await api.giftCode(g.id); setCodes((c) => ({ ...c, [g.id]: code })); })}>Show code</button>}</li>)}</ul>}</div>
    <form onSubmit={ask}><label htmlFor="g-shop">Gift card</label><select id="g-shop" value={shop} disabled={!most} onChange={pick(setShop)}>{GIFT_CARDS.map((g) => <option key={g}>{g}</option>)}</select>
      <label htmlFor="g-n">Amount</label><select id="g-n" value={n} disabled={!most} onChange={pick(setN)}>{Array.from({ length: Math.max(1, Math.min(most, 50)) }, (_, i) => <option key={i} value={i + 1}>{inr((i + 1) * GIFT_STEP)}</option>)}</select>
      <button className="btn big" disabled={!most || busy}>{busy ? "One moment…" : "Get gift card"}</button>{!most && <p>You can get a gift card once you have {points(GIFT_STEP)}.</p>}{error && <p role="alert" className="error">{error}</p>}{msg && <p role="status">{msg}</p>}</form></section>;
}
function Order({ c, reload }: { c: Conversion; reload: () => void }) {
  const waiting = new Date(c.confirmAt) > new Date(), state = c.status === "pending" ? c.held ? "Waiting for our team" : c.notHanded ? "Waiting for your order" : c.late ? "Waiting for the startup’s money" : (waiting ? `Unlocks ${day(c.confirmAt)}` : "Unlocking soon") : c.status === "confirmed" ? "Unlocked" : "Order returned", status = c.checking ? "Our team is checking" : state;
  return <li className="order"><details><summary><span><b>{c.brandName}</b>{c.role === "sharer" ? "A friend bought through your link" : `You spent ${inr(c.amountPaise)}`}</span><span className={c.status}><b>{worth(c.rewardPaise, c.reward)}</b>{status}</span></summary>
    <Trail steps={[{ what: c.placeOrderId ? "You scanned their code" : c.role === "sharer" ? "Your friend visited the store" : "You visited the store", when: day(c.clickedAt), state: "done" }, { what: c.placeOrderId ? "The seller confirmed your payment" : c.orderRef ? `The store reported order ${c.orderRef}` : "The store reported the order", when: day(c.createdAt), state: "done" },
      ...(c.refundedPaise ? [{ what: `${inr(c.refundedPaise)} was refunded, so your ${c.reward === "points" ? "points" : "cashback"} changed`, when: "", state: "done" as const }] : []),
      ...(c.status === "reversed" ? [{ what: "The order was returned", when: "", state: "off" as const }] : [{ what: c.status === "confirmed" ? "The return window closed" : "The return window closes", when: day(c.confirmAt), state: waiting ? undefined : "done" as const }, { what: c.reward === "points" ? "Ready to swap for a gift card" : "Ready to send to your UPI", when: "", state: c.status === "confirmed" ? "done" as const : undefined }])]} />{c.placeOrderId && <Link href={`/orders/${c.placeOrderId}`} className="btn small ghost" style={{ marginBottom: 20, marginRight: 8 }}>Order details</Link>}{c.status === "pending" && c.held && <p className="note">Our team has paused {c.brandName} while we look into something. Your cashback waits until we’ve decided. You don’t need to do anything.</p>}{c.status === "pending" && !c.held && c.notHanded && <p className="note">You’ve paid, but {c.brandName} hasn’t handed everything over yet. Your cashback unlocks after that. If you already have it, say so on the order.</p>}{c.status === "pending" && !c.held && !c.notHanded && c.late && <p className="note">The return window has closed, but the money {c.brandName} set aside isn’t free yet. It unlocks by itself as soon as it is.</p>}{c.canDispute && <Dispute c={c} reload={reload} />}<Ask topic="order" conversionId={c.id} label="Get help with this order" /></details></li>;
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
  return <aside>{chats.length > 0 && <><h2>Bought in a chat?</h2><p>Tell us what you paid. The seller has 72 hours to say yes or no. If they don’t, our team decides.</p><ul className="rows" style={{ marginBottom: 36 }}>{chats.map(row)}</ul></>}<h2>Is an order missing?</h2><p>Orders usually show up within a day. If yours didn’t, pick the store you visited. Startups have 72 hours to answer. If they don’t, our team decides. For big stores, wait three days first, then our team checks.</p>
    {error && <p role="alert" className="error">{error}</p>}
    {v.reports.length > 0 && <ul className="rows">{v.reports.map((r) => <li key={r.id}><div><b>{r.brandName}, {inr(r.amountPaise)}</b><span>{REPORT[r.status]}{r.status === "open" && `, until ${new Date(r.decideBy).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`}{r.auto && ", because they didn’t answer in time"}{r.reason && `: ${r.reason}`}</span></div>{r.status === "declined" && <button className="btn small ghost" disabled={busy} onClick={() => run(() => api.escalateMissing(r.id))}>Ask us to check</button>}</li>)}</ul>}
    {stores.length ? <ul className="rows">{stores.map(row)}</ul> : !v.reports.length && !chats.length && <p className="soft">Stores you visit in the next 30 days will be listed here.</p>}</aside>;
}
