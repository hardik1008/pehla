"use client";
import { inr } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { Field } from "@cashvapas/web-ui/form";
import Link from "next/link";
import { useState } from "react";
import { useSales } from "./shell";
/** For people who sell in chats or in person: the customer's code, what they paid, done. */
export function NewSale() {
  const { manual, connected, outOfFunds, reload } = useSales(), [code, setCode] = useState(""), [amount, setAmount] = useState(""), [done, setDone] = useState<{ paise: number; test: boolean }>(), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  if (!manual) return <div className="panel"><h1>New sale</h1><p>{connected ? "Your store tells us about each order by itself, so there’s nothing to enter here." : "First tell us how you take orders. Then you can enter sales here."}</p><Link className="btn" href={connected ? "/orders" : "/connect"}>{connected ? "See your orders" : "Choose how you take orders"}</Link></div>;
  async function add(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    const paise = Math.round(+amount * 100);
    try { const r = await api.addOrder(code, paise); setDone({ paise, test: r.status === "test" }); setCode(""); setAmount(""); reload(); } catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  }
  if (done) return <div className="panel sale" role="status"><h1>{done.test ? "Test order received" : "Sale added"}</h1><p className="sum good">{inr(done.paise)}</p>
    <p>{done.test ? "Your connection works. This was only a test, so it isn’t counted and costs nothing." : "Your customer can see their cashback now. It unlocks when your return window ends."}</p>
    <button className="btn big" autoFocus onClick={() => setDone(undefined)}>Add another sale</button><Link className="link" href={done.test ? "/" : "/orders"}>{done.test ? "Go to your dashboard" : "See your orders"}</Link></div>;
  return <><div className="head"><h1>New sale</h1><p>Ask your customer for the code they got from your page on Cashvapas.</p></div>
    {outOfFunds && <div className="call bad"><p><b>You’re out of funds.</b> Customers keep their cashback, but it won’t unlock until you add money.</p><Link className="btn small" href="/money">Add money</Link></div>}
    <form className="panel sale big" onSubmit={add}><Field id="ocode" label="Customer’s code" hint="Six letters and numbers"><input id="ocode" className="letters" required minLength={6} maxLength={6} autoCapitalize="characters" autoComplete="off" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s/g, ""))} /></Field>
      <Field id="oamt" label="What they paid (₹)" hint="Without delivery"><input id="oamt" type="number" inputMode="decimal" required min={1} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
      {error && <p role="alert" className="error">{error}</p>}<button className="btn big" disabled={busy}>{busy ? "Adding…" : "Add sale"}</button></form></>;
}
