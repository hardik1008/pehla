"use client";
import { inr } from "@pehla/shared";
import { api } from "@pehla/web-ui/api";
import { useAsk } from "@/components/ask";
import { when } from "@/components/bits";
import { useDesk } from "@/components/shell";
export default function Payouts() {
  const { d, busy, run } = useDesk(), ask = useAsk();
  const settle = async (p: (typeof d.payouts)[number], status: "paid" | "failed") => {
    const a = await ask(status === "paid" ? { title: `Mark ${inr(p.amountPaise)} as paid`, about: `Only after you’ve sent it to ${p.upi}. This can’t be undone.`, fields: [{ id: "ref", label: "Bank reference" }], yes: "Mark paid" } : { title: "This payment failed?", about: `${inr(p.amountPaise)} goes back to their wallet, so they can withdraw it again.`, fields: [{ id: "ref", label: "What went wrong" }], yes: "Return the money" });
    if (a) run(() => api.adminPayout(p.id, status, a.ref!));
  };
  return <><h1>Withdrawals</h1><p className="lead">Send the money from your bank first, then record it here.</p>{d.payouts.length ? <ul className="rows">{d.payouts.map((p) => <li key={p.id}><div><b>{inr(p.amountPaise)} to {p.upi}</b><span>{p.email}, asked {when(p.createdAt)}</span></div><div className="acts"><button className="btn small" disabled={busy} onClick={() => settle(p, "paid")}>Mark paid</button><button className="btn small ghost" disabled={busy} onClick={() => settle(p, "failed")}>It failed</button></div></li>)}</ul> : <p>Nobody is waiting for money.</p>}</>;
}
