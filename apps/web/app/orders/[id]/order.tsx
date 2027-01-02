"use client";
import { inr, orderFacts, orderNotes, standing, type MyPlaceOrder } from "@cashvapas/shared";
import { Ask } from "@/components/ask";
import { day } from "@/components/stall";
import { api } from "@cashvapas/web-ui/api";
import { ItemLines } from "@cashvapas/web-ui/items";
import { useRequireUser } from "@cashvapas/web-ui/user";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
const clock = (s: string) => new Date(s).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
type Open = "got" | "paid" | "cancel" | "report" | undefined;
/** One order from a scanned code. Looks again every few seconds, because the other person is answering on their own phone. */
export function StallOrder({ id }: { id: string }) {
  const user = useRequireUser(), [o, setO] = useState<MyPlaceOrder>(), [gone, setGone] = useState(""), [lost, setLost] = useState(""), [error, setError] = useState(""), [open, setOpen] = useState<Open>(), [busy, setBusy] = useState(false);
  // An answer asked for before a tap must not bring the old order back.
  const turn = useRef(0), moving = !o || o.status === "waiting" || o.can.hand || o.payment === "checking";
  const load = useCallback(async () => { const mine = ++turn.current; try { const r = await api.myPlaceOrder(id); if (mine === turn.current) { setO(r); setLost(""); } } catch (e: any) { if (mine === turn.current) (e.status === 404 || e.status === 400 ? setGone : setLost)(e.message); } }, [id]);
  useEffect(() => { if (!user || gone) return; load(); const look = () => { if (!document.hidden) load(); }, t = setInterval(look, moving ? 4000 : 30_000); document.addEventListener("visibilitychange", look); return () => { clearInterval(t); document.removeEventListener("visibilitychange", look); }; }, [user, gone, moving, load]);
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setError(""); try { await f(); setOpen(undefined); } catch (e) { setError((e as Error).message); } finally { await load(); setBusy(false); } };
  if (gone || !o) return <section className="band"><div className="stall"><h1>Your order</h1>{gone ? <><p>We can’t find that order. Make sure you’re signed in with the account you ordered with.</p><Link href="/orders" className="btn">See your orders</Link></> : lost ? <><p role="alert" className="error">{lost}</p><button className="btn" onClick={load}>Try again</button></> : <p aria-busy>Loading your order…</p>}</div></section>;
  const at = standing(o), pays = o.status === "waiting" && !o.can.agree && o.payment !== "checking", { said, lines, report } = orderNotes(o), money = o.status === "accepted" && o.cashback.status !== "reversed";
  return <section className="band"><div className="stall"><div><h1 aria-live="polite">{at.line}</h1><p className="soft">{o.brandName}, {o.place}, {day(o.createdAt)}</p></div>
    {lost && <p role="alert" className="error">We can’t check for news right now. We’ll keep trying.</p>}{error && <p role="alert" className="error">{error}</p>}
    {(o.status === "waiting" || o.status === "expired") && o.payment !== "checking" && <div className="ticket"><p>Show this to the seller</p><b className="visitcode">{o.code}</b><p>Your bill: <b>{inr(o.amountPaise)}</b></p></div>}
    {o.can.agree && <><p>You entered {inr(o.amountPaise)}. If {inr(o.offeredPaise!)} is right, you get <b>{inr(o.cashback.paise)}</b>.</p><button className="btn big" disabled={busy} onClick={() => run(() => api.agreeAmount(o.id, o.offeredPaise!))}>{inr(o.offeredPaise!)} is right</button></>}
    {pays && <>{said ? <p>{said} You get <b>{inr(o.cashback.paise)}</b> once {o.brandName} confirms they have the money.</p> : <p>Pay {o.brandName} {inr(o.amountPaise)} yourself, in cash or by UPI. You get <b>{inr(o.cashback.paise)}</b> once they confirm.</p>}
      {open !== "paid" && <button className={`btn ${said ? "ghost" : "big"}`} onClick={() => setOpen("paid")}>{said ? "Change how you paid" : "I’ve paid"}</button>}{open === "paid" && <Paid o={o} busy={busy} close={() => setOpen(undefined)} send={(p) => run(() => api.sayPaid(o.id, p))} />}
      <p className="soft">This waits for the seller until {clock(o.expiresAt)}.{!o.can.report && " If you paid and they don’t confirm within 10 minutes, you can tell us here."}</p></>}
    {lines.map((x) => <p key={x}>{x}</p>)}
    {o.can.hand && (open === "got" ? <div className="sure"><p>Say this only once you have everything. If something is missing, ask the seller first, or get help below.</p><div className="acts"><button className="btn ghost" onClick={() => setOpen(undefined)}>Back</button><button className="btn" disabled={busy} onClick={() => run(() => api.gotPlaceOrder(o.id))}>Yes, I have it all</button></div></div> : <button className="btn ghost" onClick={() => setOpen("got")}>I have my order</button>)}
    {(money || o.cashback.status === "reversed") && <Link href="/wallet" className="btn">Open your wallet</Link>}
    {o.can.report && (open === "report" ? <div className="sure"><p>{report.why}</p><div className="acts"><button className="btn ghost" onClick={() => setOpen(undefined)}>Back</button><button className="btn" disabled={busy} onClick={() => run(() => api.reportPlaceOrder(o.id))}>{report.yes}</button></div></div> : <button className={o.status === "declined" ? "btn" : "link"} onClick={() => setOpen("report")}>{report.ask}</button>)}
    {o.can.cancel && o.status === "waiting" && (open === "cancel" ? <div className="sure"><p>{said ? "If you did pay, don’t cancel. You’d lose the cashback, and the seller couldn’t confirm it any more." : "Only cancel if you aren’t buying. You can always scan the code again."}</p><div className="acts"><button className="btn ghost" onClick={() => setOpen(undefined)}>Keep it</button><button className="btn" disabled={busy} onClick={() => run(() => api.cancelPlaceOrder(o.id))}>Cancel the order</button></div></div> : <button className="link" onClick={() => setOpen("cancel")}>Cancel this order</button>)}
    <Four o={o} /><Ask topic="order" orderId={o.id} label="Get help with this order" /></div></section>;
}
function Four({ o }: { o: MyPlaceOrder }) {
  return <section aria-labelledby="facts">{o.items.length > 0 && <div style={{ marginBottom: 20 }}><h2>What you bought</h2><ItemLines items={o.items} /></div>}<h2 id="facts">Where it stands</h2><dl><div><dt>Bill</dt><dd>{inr(o.amountPaise)}</dd></div>{orderFacts(o).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}<div><dt>Code</dt><dd>{o.code}</dd></div></dl></section>;
}
function Paid({ o, busy, close, send }: { o: MyPlaceOrder; busy: boolean; close: () => void; send: (p: { method: "cash" | "upi"; paymentRef?: string }) => void }) {
  const [how, setHow] = useState<"cash" | "upi">(o.method ?? "upi"), [ref, setRef] = useState(o.paymentRef ?? "");
  return <form className="sure" onSubmit={(e) => { e.preventDefault(); send({ method: how, ...(how === "upi" && ref.trim() ? { paymentRef: ref } : {}) }); }}><fieldset><legend>How did you pay?</legend><div className="tabs"><button type="button" aria-pressed={how === "upi"} onClick={() => setHow("upi")}>UPI</button><button type="button" aria-pressed={how === "cash"} onClick={() => setHow("cash")}>Cash</button></div></fieldset>
    {how === "upi" && <div className="field"><label htmlFor="ref">UPI reference number, if you have it</label><input id="ref" maxLength={40} autoComplete="off" autoCapitalize="characters" value={ref} onChange={(e) => setRef(e.target.value)} /><small>It’s in your payment app, and helps the seller find your payment. Don’t enter your UPI ID or PIN.</small></div>}
    <div className="acts"><button type="button" className="btn ghost" onClick={close}>Back</button><button className="btn" disabled={busy}>Tell the seller</button></div></form>;
}
