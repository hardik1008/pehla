"use client";
import { CATEGORIES, inr, PALETTES, splitOrder, type Category, type StudioOffer } from "@cashvapas/shared";
import { useState } from "react";
import { Field } from "@cashvapas/web-ui/form";
import { Matchbox } from "@/components/ui";
import { api } from "@cashvapas/web-ui/api";
export function BrandForm({ done }: { done: () => void }) {
  const [f, set] = useState({ name: "", tagline: "", story: "", category: "food" as Category, palette: 0, websiteUrl: "" }), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const on = (k: keyof typeof f) => (e: React.ChangeEvent<any>) => set({ ...f, [k]: e.target.value });
  async function submit(e: React.FormEvent) { e.preventDefault(); setBusy(true); setError(""); try { await api.createBrand(f); done(); } catch (x) { setError((x as Error).message); } finally { setBusy(false); } }
  return <section className="band setup"><form onSubmit={submit}><h1>List your startup</h1><p>It’s free. You pay only when an order comes in.</p>
    <Field id="name" label="Startup name"><input id="name" required maxLength={40} value={f.name} onChange={on("name")} /></Field>
    <Field id="tag" label="What you sell, in one line"><input id="tag" required minLength={5} maxLength={80} value={f.tagline} onChange={on("tagline")} /></Field>
    <Field id="cat" label="Category"><select id="cat" value={f.category} onChange={on("category")}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
    <fieldset><legend>Label colour</legend>{PALETTES.map((p, i) => <label key={i} className="swatch" style={{ background: p.ground }}><input type="radio" name="palette" checked={f.palette === i} onChange={() => set({ ...f, palette: i })} aria-label={`Colour ${i + 1}`} /></label>)}</fieldset>
    <Field id="url" label="Where people order" hint="Your website, Instagram or WhatsApp link"><input id="url" type="url" required placeholder="https://" value={f.websiteUrl} onChange={on("websiteUrl")} /></Field>
    <Field id="story" label="Your story" hint="Why you started, what makes it good. Optional."><textarea id="story" rows={4} maxLength={1500} value={f.story} onChange={on("story")} /></Field>
    {error && <p role="alert" className="error wide">{error}</p>}<button className="btn big wide" disabled={busy}>{busy ? "Saving…" : "Send for review"}</button></form>
    <Matchbox brand={{ category: f.category, palette: f.palette, name: f.name || "Your name" }} number={1} /></section>;
}
export function OfferForm({ site, feeBps, done }: { site: string; feeBps: number; done: () => void }) {
  const [f, set] = useState({ title: "", details: "", landingUrl: site, coupon: "", pub: "10", mem: "15", shr: "5", cap: "5000", hold: "14", budget: "10000" }), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const on = (k: keyof typeof f) => (e: React.ChangeEvent<any>) => set({ ...f, [k]: e.target.value }), bp = (s: string) => Math.round(+s * 100);
  const cost = splitOrder(1000_00, { userBps: bp(f.mem), sharerBps: bp(f.shr), platformBps: feeBps, orderCapPaise: Math.max(1, bp(f.cap)) }).cost;
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try { await api.createOffer({ title: f.title, details: f.details, landingUrl: f.landingUrl, coupon: f.coupon, publicBps: bp(f.pub), memberBps: bp(f.mem), sharerBps: bp(f.shr), orderCapPaise: bp(f.cap), holdDays: +f.hold, budgetPaise: bp(f.budget) }); done(); }
    catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  }
  const num = (k: keyof typeof f, label: string, hint: string, min: number, max: number) => <Field id={k} label={label} hint={hint}><input id={k} type="number" required min={min} max={max} step="any" value={f[k]} onChange={on(k)} /></Field>;
  return <form className="offerform" onSubmit={submit}>
    <Field wide id="title" label="Title"><input id="title" required minLength={5} maxLength={80} value={f.title} onChange={on("title")} placeholder="Cashback on every order" /></Field>
    <Field wide id="landing" label="Link shoppers land on"><input id="landing" type="url" required value={f.landingUrl} onChange={on("landingUrl")} /></Field>
    {num("pub", "Cashback %", "For everyone", 1, 70)}{num("mem", "Campus rate %", "For verified campus emails", 1, 70)}{num("shr", "Sharing reward %", "For whoever sent the buyer", 0, 70)}
    {num("cap", "Counts on the first ₹", "Limits your cost on big orders", 100, 1e7)}{num("hold", "Return window, days", "Cashback unlocks after this", 0, 90)}{num("budget", "Total budget ₹", "The offer hides when it’s used up", 500, 1e8)}
    <Field wide id="det" label="Terms" hint="What counts and what doesn’t"><textarea id="det" rows={2} maxLength={600} value={f.details} onChange={on("details")} /></Field>
    <p className="note wide">On a ₹1,000 order you’d pay at most {inr(cost)}, including Cashvapas’s {feeBps / 100}% fee.</p>
    {error && <p role="alert" className="error wide">{error}</p>}<button className="btn big wide" disabled={busy}>{busy ? "Saving…" : "Send for review"}</button></form>;
}

const localTime = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
export function DropForm({ offers, feeBps, done }: { offers: StudioOffer[]; feeBps: number; done: () => void }) {
  const [f, set] = useState(() => ({ offerId: offers[0]!.id, rate: String(Math.min(70, offers[0]!.memberBps / 100 + 15)), slots: "50", start: localTime(new Date(Date.now() + 24 * 3600_000)), hours: "3" })), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const on = (k: keyof typeof f) => (e: React.ChangeEvent<any>) => set({ ...f, [k]: e.target.value }), o = offers.find((x) => x.id === f.offerId)!;
  const most = splitOrder(o.orderCapPaise, { userBps: Math.round(+f.rate * 100), sharerBps: o.sharerBps, platformBps: feeBps, orderCapPaise: o.orderCapPaise }).cost * +f.slots;
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    const start = new Date(f.start);
    try { await api.createDrop({ offerId: f.offerId, bps: Math.round(+f.rate * 100), slots: +f.slots, startsAt: start.toISOString(), endsAt: new Date(start.getTime() + +f.hours * 3600_000).toISOString() }); done(); } catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  }
  return <form className="offerform dropform" onSubmit={submit}>
    <Field wide id="d-offer" label="Offer"><select id="d-offer" value={f.offerId} onChange={on("offerId")}>{offers.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></Field>
    <Field id="d-rate" label="Drop cashback %" hint={`Must beat your usual ${o.memberBps / 100}%`}><input id="d-rate" type="number" required min={1} max={70} step="any" value={f.rate} onChange={on("rate")} /></Field>
    <Field id="d-slots" label="Number of buyers" hint="From 5 to 1,000"><input id="d-slots" type="number" required min={5} max={1000} value={f.slots} onChange={on("slots")} /></Field>
    <Field id="d-start" label="Starts"><input id="d-start" type="datetime-local" required value={f.start} onChange={on("start")} /></Field>
    <Field id="d-hours" label="Lasts, hours"><input id="d-hours" type="number" required min={0.25} max={168} step="any" value={f.hours} onChange={on("hours")} /></Field>
    <p className="note wide">If every buyer places a very large order, this drop costs at most {inr(most)}. Keep enough funds to cover your likely orders.</p>
    {error && <p role="alert" className="error wide">{error}</p>}<button className="btn big wide" disabled={busy}>{busy ? "Saving…" : "Send for review"}</button></form>;
}
