"use client";
import { inr, type AdminApproval, type AdminMoney } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useCallback, useEffect, useState } from "react";
import { useAsk } from "@/components/ask";
import { when } from "@/components/bits";
import { useDesk } from "@/components/shell";
const WHAT: Record<AdminApproval["kind"], string> = { "brand.fund": "Add funds to", "payout.settle": "Mark paid: withdrawal by", "takeout.settle": "Mark paid: money back to" };
export default function Approvals() {
  const { d, busy, run } = useDesk(), ask = useAsk(), [m, setM] = useState<AdminMoney>(), [error, setError] = useState(""), load = useCallback(() => api.adminMoney().then(setM, (e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load, d]);
  const approve = async (a: AdminApproval) => { if (await ask({ title: `Approve ${inr(a.amountPaise)}?`, about: `Check in the bank that reference ${a.reference} is there, for this amount. This can’t be undone.`, yes: "I checked, approve" })) run(async () => { await api.adminApprove(a.id, true); await load(); }); };
  const settle = async (t: AdminMoney["takeouts"][number], status: "paid" | "failed") => {
    const a = await ask(status === "paid" ? { title: `Mark ${inr(t.amountPaise)} as paid`, about: `Only after it has reached ${t.upi}. This can’t be undone.`, fields: [{ id: "ref", label: "Bank reference" }], yes: "Mark paid" } : { title: `Return ${inr(t.amountPaise)}?`, about: `It goes back into ${t.brandName}’s funds. The founder sees your reason.`, fields: [{ id: "ref", label: "Reason" }], yes: "Return it" });
    if (a) run(async () => { const r = await api.adminTakeout(t.id, status, a.ref!); await load(); return r; });
  };
  return <><h1>To approve</h1>{error && <p role="alert" className="error">{error}</p>}{!m ? !error && <p aria-busy>Loading…</p> : <>
    <p className="lead">Payments typed in by hand from {inr(m.secondPersonFromPaise)} wait here until a second person checks them.</p>
    {m.approvals.length ? <ul className="rows">{m.approvals.map((a) => <li key={a.id}><div><b>{inr(a.amountPaise)}. {WHAT[a.kind]} {a.who}</b><span>Bank reference {a.reference}</span><span>Entered by {a.mine ? "you" : a.by}, {when(a.createdAt)}</span></div><div className="acts">{a.mine ? <button className="btn small ghost" disabled={busy} onClick={() => run(async () => { await api.adminApprove(a.id, false); await load(); })}>Take it back</button> : <><button className="btn small" disabled={busy} onClick={() => approve(a)}>Approve</button><button className="btn small ghost" disabled={busy} onClick={() => run(async () => { await api.adminApprove(a.id, false); await load(); })}>Refuse</button></>}</div></li>)}</ul> : <p>Nothing is waiting for a second person.</p>}
    <h2>Startups taking money out</h2><p className="soft">This is money they added and didn’t use. Send it from the bank first, then record it here.</p>
    {m.takeouts.length ? <ul className="rows">{m.takeouts.map((t) => <li key={t.id}><div><b>{inr(t.amountPaise)} to {t.upi}</b><span>{t.brandName}, asked {when(t.createdAt)}</span></div>{t.asked ? <span>Waiting for a second person</span> : <div className="acts"><button className="btn small" disabled={busy} onClick={() => settle(t, "paid")}>Mark paid</button><button className="btn small ghost" disabled={busy} onClick={() => settle(t, "failed")}>Return it</button></div>}</li>)}</ul> : <p>Nobody has asked.</p>}</>}</>;
}
