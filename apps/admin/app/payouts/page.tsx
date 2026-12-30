"use client";
import { inr, PAYOUT_FLAGS } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useAsk } from "@/components/ask";
import { when } from "@/components/bits";
import { byHand, useDesk } from "@/components/shell";
export default function Payouts() {
  const { d, busy, run } = useDesk(), ask = useAsk(), auto = d.payoutMode !== "manual", hand = byHand(d), going = d.payouts.filter((p) => !hand.includes(p));
  type P = (typeof hand)[number];
  const settle = async (p: P, status: "paid" | "failed") => {
    const a = await ask(status === "paid" ? { title: `Mark ${inr(p.amountPaise)} as paid`, about: `Only after it has reached ${p.upi}. This can’t be undone.`, fields: [{ id: "ref", label: "Bank reference" }], yes: "Mark paid" } : { title: "This payment failed?", about: `${inr(p.amountPaise)} goes back to their wallet, so they can withdraw it again.${p.stage === "stuck" ? " Be sure at Razorpay that it didn’t arrive, or they’ll be paid twice." : ""}`, fields: [{ id: "ref", label: "What went wrong" }], yes: "Return the money" });
    if (a) run(() => api.adminPayout(p.id, status, a.ref!));
  };
  const send = async (p: P) => { if (await ask({ title: `Send ${inr(p.amountPaise)}?`, about: `It goes to ${p.upi} straight away and can’t be called back.`, yes: "Send it" })) run(() => api.adminPayout(p.id, "send", "")); };
  const brake = async () => { const on = d.payoutMode === "auto"; if (!on || (await ask({ title: "Pause all withdrawals?", about: "Nothing more is sent until you resume. People can still ask for withdrawals, and money already sent isn’t affected.", yes: "Pause" }))) run(() => api.pausePayouts(on)); };
  return <><div className="split" style={{ marginBottom: 22 }}><h1>Withdrawals</h1>{auto && <button className="btn small ghost" disabled={busy} onClick={brake}>{d.payoutMode === "auto" ? "Pause all" : "Resume"}</button>}</div>
    {d.payoutMode === "paused" && <p role="status" className="error">Paused. Nothing is being sent.</p>}
    <p className="lead" style={{ marginTop: 0 }}>{auto ? "Ordinary withdrawals send themselves. These need a person first." : "Send the money from your bank first, then record it here."}</p>
    {hand.length ? <ul className="rows">{hand.map((p) => <li key={p.id}><div><b>{inr(p.amountPaise)} to {p.upi}</b><span>{p.email}, asked {when(p.createdAt)}</span>{p.flags.map((f) => <span key={f} className="why">{PAYOUT_FLAGS[f]}</span>)}{p.problem && <span className="why">{p.problem}</span>}{p.stage === "stuck" && <span>Reference at Razorpay: {p.id}</span>}</div>
      <div className="acts">{auto && p.stage === "review" && <button className="btn small" disabled={busy} onClick={() => send(p)}>Send it</button>}<button className={`btn small ${auto ? "ghost" : ""}`} disabled={busy} onClick={() => settle(p, "paid")}>Mark paid</button><button className="btn small ghost" disabled={busy} onClick={() => settle(p, "failed")}>{p.stage === "stuck" ? "It failed" : "Return it"}</button></div></li>)}</ul> : <p>Nobody is waiting for you.</p>}
    {going.length > 0 && <><h2>On their way</h2><ul className="rows">{going.map((p) => <li key={p.id}><div><b>{inr(p.amountPaise)} to {p.upi}</b><span>{p.email}, asked {when(p.createdAt)}</span>{p.problem && <span>{p.problem}</span>}</div><span>{p.stage === "sent" ? "With the bank" : d.payoutMode === "paused" ? "Paused" : "Sending"}</span></li>)}</ul></>}</>;
}
