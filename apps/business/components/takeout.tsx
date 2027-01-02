"use client";
import { inr, type Takeouts } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useConfirm } from "@cashvapas/web-ui/confirm";
import { Field } from "@cashvapas/web-ui/form";
import { useEffect, useRef, useState } from "react";
const day = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short" }), STATE = { requested: "On its way", paid: "Sent", failed: "Returned to your funds" } as const;
/** Getting unused money back. */
export function TakeOut({ reload }: { reload: () => Promise<unknown> }) {
  const guard = useConfirm(), [d, setD] = useState<Takeouts>(), [open, setOpen] = useState(false), [rupees, setRupees] = useState(""), [upi, setUpi] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false), key = useRef("");
  const load = () => api.takeouts().then(setD, (e) => setError(e.message)); useEffect(() => { load(); }, []);
  async function ask(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(""); key.current ||= crypto.randomUUID();
    try { await guard(() => api.takeOut({ key: key.current, amountPaise: Math.round(+rupees * 100), upi })); key.current = ""; setOpen(false); setRupees(""); await Promise.all([load(), reload()]); } catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  }
  if (!d) return error ? <p role="alert" className="error">{error}</p> : null;
  const waiting = d.takeouts.some((t) => t.status === "requested"), can = d.sparePaise >= 100_00 && !waiting;
  return <><div className="split"><h2>Take money out</h2>{can && !open && <button className="btn small ghost" onClick={() => setOpen(true)}>Take out</button>}</div>
    <p>You can take back {inr(d.sparePaise)} that you haven’t used. {waiting ? "You already asked for some, and we send that first." : "Our team sends it to your UPI ID, usually within two working days."}</p>{d.freshPaise > 0 && <p className="soft">{inr(d.freshPaise)} you added online can be used for cashback now, but only leaves after {d.holdDays} days, once the bank can’t take it back.</p>}
    {open && can && <form className="topup" onSubmit={ask}><Field id="to-amount" label="Amount ₹" hint="From ₹100"><input id="to-amount" type="number" required min={100} max={Math.min(1e5, Math.floor(d.sparePaise / 100))} step="any" value={rupees} onChange={(e) => { key.current = ""; setRupees(e.target.value); }} /></Field><Field id="to-upi" label="Your UPI ID"><input id="to-upi" required placeholder="name@bank" autoCapitalize="none" value={upi} onChange={(e) => { key.current = ""; setUpi(e.target.value.trim()); }} /></Field><p className="soft">Your offers hide if what’s left can’t cover cashback on a ₹100 order.</p>{error && <p role="alert" className="error">{error}</p>}<div className="back"><button className="btn" disabled={busy}>{busy ? "Asking…" : "Ask for it"}</button><button type="button" className="link" onClick={() => setOpen(false)}>Cancel</button></div></form>}
    {d.takeouts.length > 0 && <ul className="rows">{d.takeouts.map((t) => <li key={t.id}><div><b>{inr(t.amountPaise)}</b><span>{day(t.createdAt)}, to {t.upi}</span></div><span>{STATE[t.status]}</span></li>)}</ul>}</>;
}
