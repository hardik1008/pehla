"use client";
import { inr, type StudioPlaceOrders } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { Field } from "@cashvapas/web-ui/form";
import { useCallback, useEffect, useRef, useState } from "react";
import { ItemLines } from "@cashvapas/web-ui/items";
import { useSales } from "./shell";
import { ToHand } from "./show-bill";
type Order = StudioPlaceOrders["orders"][number];
const ago = (s: string) => { const m = Math.max(0, Math.floor((Date.now() - Date.parse(s)) / 60_000)); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} hr ago` : `${Math.floor(m / 1440)} ${m < 2880 ? "day" : "days"} ago`; };
/** Only what the customer told us. The seller is the one who knows whether the money came. */
const said = (o: Order) => o.payment === "claimed" ? o.method === "cash" ? "They say they paid in cash." : `They say they paid by UPI${o.paymentRef ? `, reference ${o.paymentRef}` : ""}.` : o.payment === "checking" ? "They reported that you didn’t answer." : "They haven’t said they’ve paid yet.";
/** People at the counter right now. Looks for new ones every few seconds while the screen is open. */
export function Counter({ changed }: { changed: () => void }) {
  const { owner, reload } = useSales(), [list, setList] = useState<Order[]>([]), [lost, setLost] = useState(false), [error, setError] = useState(""), [done, setDone] = useState(""), [open, setOpen] = useState<{ id: string; what: "amount" | "no" }>(), [rupees, setRupees] = useState(""), [why, setWhy] = useState(""), [later, setLater] = useState<string[]>([]), [busy, setBusy] = useState(false);
  // An answer asked for before a tap must not bring the old list back.
  const turn = useRef(0), seen = useRef<string[]>([]);
  const load = useCallback(async () => { const mine = ++turn.current; try { const r = await api.studioPlaceOrders(); if (mine === turn.current) { const open = r.orders.filter((o) => o.can.confirm).map((o) => o.id);
    // One left the list without a tap here: the customer agreed, or a colleague answered.
    if (seen.current.some((id) => !open.includes(id))) changed();
    seen.current = open; setList(r.orders); setLost(false); } } catch { if (mine === turn.current) setLost(true); } }, [changed]);
  useEffect(() => { load(); const look = () => { if (!document.hidden) load(); }, t = setInterval(look, 4000); document.addEventListener("visibilitychange", look); return () => { clearInterval(t); document.removeEventListener("visibilitychange", look); }; }, [load]);
  const run = async (o: Order, f: () => Promise<string>) => {
    setBusy(true); setError(""); setDone("");
    try { setDone(await f()); setOpen(undefined); setRupees(""); setWhy(""); reload(); } catch (e) { setError(`Code ${o.code}: ${(e as Error).message}`); } finally { await load(); setBusy(false); }
  };
  const confirm = (o: Order, paise: number) => run(o, async () => (await api.confirmPlaceOrder(o.id, paise, later.includes(o.id))).status === "accepted" ? later.includes(o.id) ? `Confirmed: ${inr(paise)}, code ${o.code}. Tell us here when you hand it over.` : `Confirmed: ${inr(paise)}, code ${o.code}. Their cashback is on its way.` : `We asked your customer to agree to ${inr(paise)}, code ${o.code}. It counts once they do.`);
  // Owners answer a reported order in the list of reports, where they can also say no to it.
  const mine = list.filter((o) => o.can.confirm && !(owner && o.report)), now = mine.filter((o) => o.status === "waiting"), late = mine.filter((o) => o.status !== "waiting");
  const card = (o: Order) => <li key={o.id}><div className="bill"><div><b className="code">{o.code}</b><span>{o.place}, {ago(o.createdAt)}{o.customer ? `. Customer ${o.customer}` : ""}</span></div><b className="sum">{inr(o.amountPaise)}</b></div>
    <p>{said(o)} {o.payment !== "checking" && "Check your own app or cash before you confirm."}</p>
    {o.items.length > 0 && <ItemLines items={o.items} />}
    {o.similar && <p className="error">You already have a sale like this from the same customer today. Make sure this is a second one.</p>}
    {o.offeredPaise !== null && <p className="tag wait">You said {inr(o.offeredPaise)}. Waiting for them to agree</p>}
    {o.costPaise !== null && <p className="soft">Costs you {inr(o.costPaise)} {o.offeredPaise !== null ? "once they agree" : "if you confirm"}</p>}
    {open?.id !== o.id && <label className="agree"><input type="checkbox" checked={later.includes(o.id)} onChange={(e) => setLater((l) => e.target.checked ? [...l, o.id] : l.filter((x) => x !== o.id))} /><span>I’ll hand it over later</span></label>}
    {open?.id !== o.id ? <div className="acts"><button className="btn" disabled={busy} onClick={() => confirm(o, o.amountPaise)}>I got {inr(o.amountPaise)}</button><button className="btn ghost" disabled={busy} onClick={() => { setRupees(""); setDone(""); setOpen({ id: o.id, what: "amount" }); }}>Different amount</button>{o.payment !== "checking" && <button className="btn ghost" disabled={busy} onClick={() => { setWhy(""); setDone(""); setOpen({ id: o.id, what: "no" }); }}>Not mine</button>}</div>
      : open.what === "amount" ? <form className="topup" onSubmit={(e) => { e.preventDefault(); confirm(o, Math.round(Number(rupees) * 100)); }}><Field id="got" label="What did you get (₹)?" hint="Your customer has to agree before it counts."><input id="got" type="number" inputMode="decimal" required autoFocus min={1} max={100000} step="0.01" value={rupees} onChange={(e) => setRupees(e.target.value)} /></Field><div className="acts"><button type="button" className="btn ghost" onClick={() => setOpen(undefined)}>Back</button><button className="btn" disabled={busy}>Send to customer</button></div></form>
      : <form className="topup" onSubmit={(e) => { e.preventDefault(); run(o, async () => { await api.declinePlaceOrder(o.id, why); return `Declined, code ${o.code}. Your customer can ask our team to check.`; }); }}><Field id="whynot" label="Why isn’t it yours?" hint="Your customer sees this."><input id="whynot" required autoFocus minLength={5} maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} /></Field><div className="acts"><button type="button" className="btn ghost" onClick={() => setOpen(undefined)}>Back</button><button className="btn" disabled={busy}>Decline</button></div></form>}</li>;
  return <>{error && <p role="alert" className="error">{error}</p>}<div role="status">{done && <p className="good">{done}</p>}</div>{lost && <p role="alert" className="error">We can’t check for new orders. We’ll keep trying.</p>}
    {now.length > 0 && <section className="panel counter"><h2>{now.length === 1 ? "1 customer is waiting" : `${now.length} customers are waiting`}</h2><ul>{now.map(card)}</ul></section>}
    <ToHand orders={list.filter((o) => o.can.hand)} busy={busy} give={(id, items) => { const o = list.find((x) => x.id === id)!; run(o, async () => (await api.handOver(id, items)).handover === "done" ? `Handed over, code ${o.code}.` : `Saved. Code ${o.code} still has something to hand over.`); }} />
    {late.length > 0 && <section className="panel counter"><details><summary>{late.length === 1 ? "1 order wasn’t confirmed in time" : `${late.length} orders weren’t confirmed in time`}</summary><p>If you did get the money, you can still confirm for 7 days.</p><ul>{late.map(card)}</ul></details></section>}</>;
}
/** All of it came back, or part of the money. */
export function Returned({ id, left, busy, close, run }: { id: string; left: number; busy: boolean; close: () => void; run: (f: () => Promise<unknown>) => void }) {
  const { owner } = useSales(), [part, setPart] = useState(false), [rupees, setRupees] = useState(""), [key] = useState(() => crypto.randomUUID());
  return <form className="report" style={{ marginTop: 12, textAlign: "left" }} onSubmit={(e) => { e.preventDefault(); run(() => api.returnPlaceOrder(id, part ? { key, amountPaise: Math.round(Number(rupees) * 100) } : { key })); }}>
    <fieldset className="chips"><legend className="sr">What did you give back?</legend><button type="button" aria-pressed={!part} onClick={() => setPart(false)}>Everything</button><button type="button" aria-pressed={part} onClick={() => setPart(true)}>Part of the money</button></fieldset>
    {part ? <Field id="gaveback" label="How much did you give back (₹)?" hint="The cashback is worked out again on what they kept."><input id="gaveback" type="number" inputMode="decimal" required autoFocus min={1} max={left / 100} step="0.01" value={rupees} onChange={(e) => setRupees(e.target.value)} /></Field> : <p>We take the customer’s cashback back{owner ? ", and it costs you nothing" : ""}. This can’t be undone.</p>}
    <div className="acts"><button type="button" className="btn small ghost" onClick={close}>Keep it</button><button className="btn small" disabled={busy}>{part ? "Save" : "Yes, it was returned"}</button></div></form>;
}
