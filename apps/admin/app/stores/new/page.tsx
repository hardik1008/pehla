"use client";
import { CATEGORIES } from "@pehla/shared";
import { api } from "@pehla/web-ui/api";
import { useConfirm } from "@pehla/web-ui/confirm";
import { Copy, Field } from "@pehla/web-ui/form";
import Link from "next/link";
import { useState } from "react";
import { SITE } from "@/components/bits";
/** Bigger stores that pay commission through an affiliate network. */
export default function NewPartner() {
  const guard = useConfirm(), [done, setDone] = useState<{ id: string; url: string }>(), [error, setError] = useState(""), [busy, setBusy] = useState(false), [f, set] = useState({ name: "", tagline: "", category: "fashion", websiteUrl: "", template: "", click: "click", order: "order", amount: "amount", status: "status", rate: "3", hold: "45", credit: "25000" });
  const on = (k: keyof typeof f) => (e: React.ChangeEvent<any>) => set({ ...f, [k]: e.target.value }), input = (k: keyof typeof f, label: string, hint?: string, wide = false, p: React.InputHTMLAttributes<HTMLInputElement> = {}) => <Field id={k} label={label} hint={hint} wide={wide}><input id={k} required value={f[k]} onChange={on(k)} {...p} /></Field>, num = { type: "number", min: 0, step: "any" };
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const r = await guard(() => api.addPartner({ name: f.name, tagline: f.tagline, category: f.category, websiteUrl: f.websiteUrl, template: f.template, click: f.click, order: f.order, amount: f.amount, status: f.status, publicBps: Math.round(+f.rate * 100), holdDays: +f.hold, creditPaise: Math.round(+f.credit * 100) }));
      setDone({ id: r.id, url: `${SITE}/api/v1/postback/${r.id}?token=${r.secret}&${f.click}=[sub ID]&${f.order}=[order ID]&${f.amount}=[sale amount]&${f.status}=[status]` });
    } catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  }
  if (done) return <><h1>{f.name} is set up</h1><p className="lead">Give this address to the network as your postback URL. Replace each part in brackets with the network’s own placeholder. It’s shown once, and it contains a password.</p><Copy label="Postback URL" value={done.url} /><p style={{ marginTop: 24 }}><Link className="btn" href={`/stores/${done.id}`}>Next, test it</Link></p></>;
  return <><h1>Add a partner store</h1><p className="lead">For bigger stores you reach through an affiliate network. Shoppers get their cashback only after the network pays you.</p><form className="offerform" onSubmit={submit}>
    {input("name", "Store name")}{input("tagline", "In one line")}<Field id="category" label="Category"><select id="category" value={f.category} onChange={on("category")}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
    {input("websiteUrl", "Page shoppers land on", undefined, true, { type: "url", placeholder: "https://" })}{input("template", "Tracking link from the network", "Put {click} where the sub ID goes, and {url} where the landing page goes", true, { placeholder: "https://network.example/c?sub1={click}&url={url}" })}
    {input("rate", "Cashback %", "Less than the commission you get", false, num)}{input("hold", "Days until it can unlock", "The network’s validation time", false, num)}{input("credit", "Credit limit ₹", "Unpaid cashback allowed before the store hides", false, num)}
    {input("click", "Sub ID is sent as")}{input("order", "Order ID is sent as")}{input("amount", "Sale amount is sent as")}{input("status", "Status is sent as")}
    {error && <p role="alert" className="error wide">{error}</p>}<button className="btn big wide" disabled={busy}>{busy ? "Adding…" : "Add store"}</button></form></>;
}
