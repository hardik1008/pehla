"use client";
import { CATEGORIES, isAmazon, type Reward } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useConfirm } from "@cashvapas/web-ui/confirm";
import { Copy, Field } from "@cashvapas/web-ui/form";
import Link from "next/link";
import { useState } from "react";
import { SITE } from "@/components/bits";
type Way = { websiteUrl: string; tagline: string; category: string; method: "network" | "tag"; reward: Reward; app: "yes" | "no"; note: string };
/** What each store allowed when we last read its rules, in December 2026. They change, so the page says to check. */
const KNOWN: Record<string, Way> = {
  Ajio: { websiteUrl: "https://www.ajio.com/", tagline: "Fashion from hundreds of brands", category: "fashion", method: "network", reward: "cash", app: "yes", note: "INRDeals lists Ajio as allowing cashback." },
  Myntra: { websiteUrl: "https://www.myntra.com/", tagline: "Fashion and beauty", category: "fashion", method: "network", reward: "cash", app: "yes", note: "INRDeals lists Myntra as allowing cashback. Cuelinks doesn’t allow promoting it on Telegram." },
  Flipkart: { websiteUrl: "https://www.flipkart.com/", tagline: "Phones, home, fashion and more", category: "tech", method: "network", reward: "points", app: "yes", note: "INRDeals lists Flipkart as rewards points only, so shoppers get points and never cash." },
  Amazon: { websiteUrl: "https://www.amazon.in/", tagline: "Almost everything, delivered", category: "home", method: "tag", reward: "none", app: "no", note: "Amazon doesn’t let partners give anything for buying, or use its links in an app. You still earn its commission on the website." },
};
/** Bigger stores that pay us commission. */
export default function NewPartner() {
  const guard = useConfirm(), [done, setDone] = useState<{ id: string; url: string | null }>(), [error, setError] = useState(""), [busy, setBusy] = useState(false), [f, set] = useState({ name: "", tagline: "", category: "fashion", websiteUrl: "", method: "network", reward: "cash", app: "yes", value: "", template: "", click: "click", order: "order", amount: "amount", status: "status", commission: "", rate: "", hold: "60", credit: "25000" });
  const on = (k: keyof typeof f) => (e: React.ChangeEvent<any>) => set({ ...f, [k]: e.target.value }), input = (k: keyof typeof f, label: string, hint?: string, wide = false, p: React.InputHTMLAttributes<HTMLInputElement> = {}) => <Field id={k} label={label} hint={hint} wide={wide}><input id={k} required value={f[k]} onChange={on(k)} {...p} /></Field>, num = { type: "number", min: 0, step: "any" };
  const pick = (k: keyof typeof f, label: string, options: [string, string][], hint?: string, off = false) => <Field id={k} label={label} hint={hint}><select id={k} value={f[k]} disabled={off} onChange={on(k)}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>;
  const tag = f.method === "tag", amazon = isAmazon(f.websiteUrl), reward = tag || amazon ? "none" : f.reward as Reward, inApp = !amazon && f.app === "yes", known = KNOWN[f.name];
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    const common = { name: f.name, tagline: f.tagline, category: f.category, websiteUrl: f.websiteUrl, method: f.method, reward, inApp };
    try {
      const r = await guard(() => api.addPartner(tag ? { ...common, value: f.value } : { ...common, template: f.template, click: f.click, order: f.order, amount: f.amount, status: f.status, commissionBps: Math.round(+f.commission * 100), publicBps: reward === "none" ? 0 : Math.round(+f.rate * 100), holdDays: +f.hold, creditPaise: Math.round(+f.credit * 100) }));
      setDone({ id: r.id, url: r.secret && `${SITE}/api/v1/postback/${r.id}?token=${r.secret}&${f.click}=[sub ID]&${f.order}=[order ID]&${f.amount}=[sale amount]&${f.status}=[status]` });
    } catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  }
  if (done && !done.url) return <><h1>{f.name} is in the shop</h1><p className="lead">Every link to it now carries your ID. Open one and check that your ID is in the address. Sales show in the store’s own reports, not here.</p><p style={{ marginTop: 24 }}><Link className="btn" href={`/stores/${done.id}`}>Open the store</Link></p></>;
  if (done) return <><h1>{f.name} is set up</h1><p className="lead">Give this address to the network as your postback URL. Replace each part in brackets with the network’s own placeholder. It’s shown once, and it contains a password.</p><Copy label="Postback URL" value={done.url!} /><p style={{ marginTop: 24 }}><Link className="btn" href={`/stores/${done.id}`}>Next, test it</Link></p></>;
  return <><h1>Add a partner store</h1><p className="lead">For bigger stores that pay you commission. You need your own approved account with the network or the store first.</p>
    <div className="acts" role="group" aria-label="Fill in a store we know" style={{ justifyContent: "flex-start", marginBottom: 20 }}>{Object.entries(KNOWN).map(([name, { note, ...k }]) => <button key={name} type="button" className="btn small ghost" aria-pressed={f.name === name} onClick={() => set({ ...f, name, ...k })}>{name}</button>)}</div>
    {known && <p className="note">{known.note} Checked in December 2026. Read the current terms before you go live.</p>}
    <form className="offerform" onSubmit={submit}>
    {input("name", "Store name")}{input("tagline", "In one line")}{pick("category", "Category", CATEGORIES.map((c) => [c.id, c.name]))}
    {pick("method", "How sales are counted", [["network", "An affiliate network tells us"], ["tag", "Only our ID in the link"]], tag ? "The store never tells us who bought, so shoppers can’t get anything back" : undefined)}
    {input("websiteUrl", "Page shoppers land on", undefined, true, { type: "url", placeholder: "https://" })}
    {tag ? input("value", "Your partner ID", "For Amazon, your tracking ID, like yourname-21", true) : input("template", "Tracking link from the network", "Put {click} where the sub ID goes, and {url} where the landing page goes. Without {url}, deals can’t earn", true, { placeholder: "https://network.example/c?sub1={click}&url={url}" })}
    <Field id="reward" label="What shoppers get" hint={amazon ? "Amazon doesn’t allow any reward" : "Use only what the store’s terms allow"}><select id="reward" value={reward} disabled={tag || amazon} onChange={on("reward")}><option value="cash">Cashback</option><option value="points">Points for gift cards</option><option value="none">Nothing</option></select></Field>
    <Field id="app" label="Show it in the mobile app" hint={amazon ? "Amazon doesn’t allow its links in apps" : undefined}><select id="app" value={inApp ? "yes" : "no"} disabled={amazon} onChange={on("app")}><option value="yes">Yes</option><option value="no">No, website only</option></select></Field>
    {!tag && <>{input("commission", "Commission you get, %", "If it varies by product, enter the lowest", false, num)}{reward !== "none" && input("rate", reward === "points" ? "Points for shoppers, %" : "Cashback for shoppers, %", +f.commission > 0 && +f.rate > 0 && +f.rate <= +f.commission ? `You keep ${+(+f.commission - +f.rate).toFixed(2)}%` : "Less than the commission you get", false, { ...num, max: f.commission || undefined })}
      {input("hold", "Days until it can unlock", "The network’s validation time", false, num)}{input("credit", "Credit limit ₹", "Unpaid rewards allowed before the store hides", false, num)}
      {input("click", "Sub ID is sent as")}{input("order", "Order ID is sent as")}{input("amount", "Sale amount is sent as")}{input("status", "Status is sent as")}</>}
    {error && <p role="alert" className="error wide">{error}</p>}<button className="btn big wide" disabled={busy}>{busy ? "Adding…" : "Add store"}</button></form></>;
}
