"use client";
import { hoursLines, SELLS, type Contact, type Listing } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { Field } from "@cashvapas/web-ui/form";
import { HoursField } from "@cashvapas/web-ui/hours";
import { useState } from "react";
import { useBusiness } from "./shell";
const SAYS: Record<Listing, [string, string]> = { published: ["Published", "Shoppers can find you while you have a live offer."], draft: ["Hidden", "Only you can see your page. Orders you already have carry on as usual."], archived: ["Put away", "Your page is closed. Nothing was deleted, and you can open it again."] };
/** The owner's own switch. Our team's approval is separate. */
export function Listed() {
  const { s: { brand: b }, reload } = useBusiness(), [sure, setSure] = useState<Listing>(), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const go = async (l: Listing) => { setBusy(true); setError(""); try { await api.setListing(l); await reload(); setSure(undefined); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const pick = (l: Listing, name: string, main = false) => <button className={`btn small ${main ? "" : "ghost"}`} disabled={busy} onClick={() => (l === "published" ? go(l) : setSure(l))}>{name}</button>;
  return <section className="panel"><div className="split"><h2>Who can see it</h2><span className={`tag ${b.listing === "published" ? b.status === "approved" ? "good" : "wait" : "bad"}`}>{b.listing === "published" && b.status !== "approved" ? "Waiting for our team" : SAYS[b.listing][0]}</span></div>
    <p>{b.listing === "published" && b.status !== "approved" ? "Your page opens to shoppers once our team approves it." : SAYS[b.listing][1]}</p>{error && <p role="alert" className="error">{error}</p>}
    {sure ? <div className="report" style={{ textAlign: "left" }}><p>{sure === "draft" ? "Shoppers won’t find you until you publish again. Your QR codes and offers stop working until then." : "This closes your page, your offers and your QR codes. Cashback you already owe is still paid."}</p><div className="acts" style={{ justifyContent: "flex-start" }}><button className="btn small ghost" onClick={() => setSure(undefined)}>Back</button><button className="btn small" autoFocus disabled={busy} onClick={() => go(sure)}>{sure === "draft" ? "Hide it" : "Put it away"}</button></div></div>
      : <div className="acts" style={{ justifyContent: "flex-start" }}>{b.listing !== "published" && pick("published", "Publish", true)}{b.listing === "published" && pick("draft", "Hide my page")}{b.listing !== "archived" && pick("archived", "Put it away")}</div>}</section>;
}
/** How shoppers reach them. Everything here is shown on the page, and all of it is optional. */
export function Reach() {
  const { s: { brand: b }, reload } = useBusiness(), fresh = () => ({ ...b.contact, phone: b.contact.phone ?? "", whatsapp: b.contact.whatsapp ?? "", instagram: b.contact.instagram ?? "", contactEmail: b.contact.contactEmail ?? "", billBy: b.billBy });
  const [f, setF] = useState<ReturnType<typeof fresh>>(), [error, setError] = useState(""), [busy, setBusy] = useState(false), c = b.contact;
  async function save(e: React.FormEvent) { e.preventDefault(); setBusy(true); setError(""); try { await api.setContact(f as Contact & { billBy: "any" | "items" }); await reload(); setF(undefined); } catch (x) { setError((x as Error).message); } finally { setBusy(false); } }
  if (!f) return <section className="panel"><div className="split"><h2>Contact and hours</h2>{b.status !== "suspended" && <button className="btn small ghost" aria-label="Change contact and hours" onClick={() => setF(fresh())}>Change</button>}</div>
    <dl className="recap">{[["You sell", c.sells.map((x) => SELLS.find((y) => y.id === x)?.name.toLowerCase()).join(", ") || "Not said yet"], ["Phone", c.phone], ["WhatsApp", c.whatsapp], ["Instagram", c.instagram && `@${c.instagram}`], ["Email", c.contactEmail], ["Where you deliver or meet", c.serviceArea], ["Hours", c.hours && hoursLines(c.hours).map((x) => x.join(", ")).join(". ")], ["Bills at your QR codes", b.billBy === "items" ? "Made from your product list" : "Customers can type the amount"]].map(([k, v]) => <div key={k as string}><dt>{k}</dt><dd>{v || "Not shown"}</dd></div>)}</dl></section>;
  const text = (k: "phone" | "whatsapp" | "instagram" | "contactEmail" | "serviceArea", label: string, more: React.InputHTMLAttributes<HTMLInputElement> = {}, hint?: string) => <Field id={`c-${k}`} label={label} hint={hint}><input id={`c-${k}`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...more} /></Field>;
  return <form className="panel" onSubmit={save}><h2>Contact and hours</h2><p>Shoppers see whatever you fill in here. Leave out anything you don’t want shown.</p>
    <fieldset className="plain"><legend>How you sell</legend>{SELLS.map((x) => <label key={x.id} className="agree"><input type="checkbox" checked={f.sells.includes(x.id)} onChange={(e) => setF({ ...f, sells: e.target.checked ? [...f.sells, x.id] : f.sells.filter((y) => y !== x.id) })} /><span>{x.name}</span></label>)}</fieldset>
    {text("phone", "Phone number", { type: "tel", inputMode: "tel" })}{text("whatsapp", "WhatsApp number", { type: "tel", inputMode: "tel" })}{text("instagram", "Instagram username", { autoCapitalize: "none" })}{text("contactEmail", "Email for customers", { type: "email" })}{text("serviceArea", "Where you deliver or meet", { maxLength: 120 }, "Like North campus and hostels 1 to 6")}
    <div className="field"><b>Opening hours</b><HoursField value={f.hours} set={(hours) => setF({ ...f, hours })} /></div>
    <fieldset className="plain"><legend>Bills at your QR codes</legend><label className="agree"><input type="radio" name="billby" checked={f.billBy === "any"} onChange={() => setF({ ...f, billBy: "any" })} /><span>Customers can type the amount, or pick items</span></label><label className="agree"><input type="radio" name="billby" checked={f.billBy === "items"} onChange={() => setF({ ...f, billBy: "items" })} /><span>Only items from your product list, at your prices</span></label></fieldset>
    {error && <p role="alert" className="error">{error}</p>}<div className="back"><button className="btn" disabled={busy}>{busy ? "Saving…" : "Save"}</button><button type="button" className="link" onClick={() => setF(undefined)}>Cancel</button></div></form>;
}
