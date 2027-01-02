"use client";
import { inr, type AdminMoney } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useEffect, useState } from "react";
import { Tag, when } from "@/components/bits";
const date = (s: string) => new Date(`${s}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" });
export default function Bank() {
  const [m, setM] = useState<AdminMoney>(), [error, setError] = useState(""); useEffect(() => { api.adminMoney().then(setM, (e) => setError(e.message)); }, []);
  return <><h1>Bank match</h1><p className="lead">Each finished day, our books are compared with Razorpay’s. Nothing here changes a balance: you decide what each difference means.</p>{error && <p role="alert" className="error">{error}</p>}
    {!m ? !error && <p aria-busy>Loading…</p> : !m.bankOn ? <div className="empty"><b>Razorpay isn’t connected</b><p>Once online payments are switched on, every day is compared here. Until then, check the bank statement against Activity yourself.</p></div> : !m.bankDays.length ? <p>The first day is compared after it ends.</p> : <ul className="rows">{m.bankDays.map((x) => <li key={x.day} style={{ alignItems: "flex-start" }}><div><b>{date(x.day)}</b><span>{x.payments} {x.payments === 1 ? "payment" : "payments"} in, {x.payouts} sent out, {inr(x.settledPaise)} moved to our bank</span>{x.problems.map((p) => <span key={p.id + p.what} className="why">{p.what} Razorpay calls it {p.id}.</span>)}<span>Compared {when(x.checkedAt)}</span></div><Tag kind={x.problems.length ? "bad" : "good"}>{x.problems.length ? `${x.problems.length} to look at` : "Matches"}</Tag></li>)}</ul>}</>;
}
