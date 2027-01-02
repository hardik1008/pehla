"use client";
import { inr, type StudioProduct } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { imageUrl } from "@cashvapas/web-ui/art";
import { Field, Switch } from "@cashvapas/web-ui/form";
import { useCallback, useEffect, useState } from "react";
import { SITE, useBusiness } from "./shell";
type Form = { id: string | null; kind: "product" | "service"; name: string; about: string; price: string; url: string; photo: string | null; available: boolean };
const BLANK: Form = { id: null, kind: "product", name: "", about: "", price: "", url: "", photo: null, available: true };
const toForm = (p: StudioProduct): Form => ({ id: p.id, kind: p.kind, name: p.name, about: p.about, price: p.pricePaise === null ? "" : String(p.pricePaise / 100), url: p.url ?? "", photo: p.photo, available: p.available });
export function Products() {
  const { s, link } = useBusiness(), [list, setList] = useState<StudioProduct[]>(), [max, setMax] = useState(60), [f, setF] = useState<Form>(), [sure, setSure] = useState<string>(), [error, setError] = useState(""), [busy, setBusy] = useState("");
  const load = useCallback(() => api.studioProducts().then((r) => { setList(r.products); setMax(r.max); }, (e) => setError(e.message)), []); useEffect(() => { load(); }, [load]);
  const run = async (what: string, go: () => Promise<unknown>) => { setBusy(what); setError(""); try { await go(); await load(); } catch (e) { setError((e as Error).message); } finally { setBusy(""); } };
  const save = (x: Form) => api.saveProduct(x.id, { kind: x.kind, name: x.name, about: x.about, pricePaise: x.price ? Math.round(+x.price * 100) : null, url: x.url || null, photo: x.photo, available: x.available });
  // Someone who sells in chats has no product pages to link to.
  const site = link?.method !== "manual";
  if (f) return <><div className="head"><h1>{f.id ? "Change it" : "Add to your list"}</h1></div><form className="panel" style={{ maxWidth: 640 }} onSubmit={(e) => { e.preventDefault(); run("save", async () => { await save(f); setF(undefined); scrollTo(0, 0); }); }}>
    <div className="tabs" role="group" aria-label="What is it?">{(["product", "service"] as const).map((k) => <button key={k} type="button" aria-pressed={f.kind === k} onClick={() => setF({ ...f, kind: k })}>{k === "product" ? "A product" : "A service"}</button>)}</div>
    <Field id="p-name" label="Name"><input id="p-name" required minLength={2} maxLength={60} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
    <Field id="p-price" label="Price ₹" hint="Leave empty if it depends. Shoppers then see “Ask for the price”."><input id="p-price" type="number" inputMode="decimal" min={1} max={1e7} step="any" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>
    <Field id="p-about" label="About it" hint="Size, colours, what’s included, how long it takes"><textarea id="p-about" rows={4} maxLength={600} value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} /></Field>
    {site && <Field id="p-url" label="Its page on your website" hint="Optional. Use the same website as your offer, so we can track the order."><input id="p-url" type="url" placeholder="https://" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></Field>}
    <div className="field"><b>Photo</b>{f.photo && <img className="photo" style={{ width: 160 }} src={imageUrl(f.photo, true)} alt="The photo you chose" />}<div className="acts" style={{ justifyContent: "flex-start" }}><label className="btn small ghost" style={{ position: "relative", overflow: "hidden" }}>{busy === "photo" ? "Uploading…" : f.photo ? "Change photo" : "Add a photo"}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr" disabled={!!busy} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) run("photo", async () => { const { id } = await api.addPhoto(file, true); setF((o) => o && { ...o, photo: id }); }); }} /></label>{f.photo && <button type="button" className="link" onClick={() => setF({ ...f, photo: null })}>Remove</button>}</div></div>
    <Switch name="Available now" about="Turn this off when you run out. It stays on your page, marked as not available." on={f.available} onChange={() => setF({ ...f, available: !f.available })} />
    {error && <p role="alert" className="error">{error}</p>}<div className="back"><button className="btn" disabled={!!busy}>{busy === "save" ? "Saving…" : "Save"}</button><button type="button" className="link" onClick={() => { setF(undefined); setError(""); }}>Cancel</button></div></form></>;
  const add = () => { setError(""); setF(BLANK); };
  return <><div className="head"><h1>Products and services</h1>{!!list?.length && list.length < max && <button className="btn" onClick={add}>Add one</button>}<p>Shoppers can browse and search these, and see them on your page. They show up as soon as you save, while you have a live offer.</p></div>{error && <p role="alert" className="error">{error}</p>}
    <section className="panel">{!list ? !error && <p aria-busy>Loading…</p> : list.length ? <ul className="rows goods">{list.map((p) => <li key={p.id}>{p.photo ? <img src={imageUrl(p.photo, true)} alt="" /> : <i aria-hidden />}<div><b>{p.name}</b><span>{p.pricePaise === null ? "Price on asking" : inr(p.pricePaise)}{p.kind === "service" && ", service"}</span>{p.hiddenReason ? <span className="error">Our team hid this: {p.hiddenReason}</span> : !p.available && <span>Marked not available</span>}</div>
      {sure === p.id ? <div className="acts"><button className="btn small ghost" onClick={() => setSure(undefined)}>Keep it</button><button className="btn small" autoFocus disabled={!!busy} onClick={() => run("remove", () => api.removeProduct(p.id))}>Yes, remove</button></div>
        : <div className="acts"><button className="btn small ghost" onClick={() => { setError(""); setF(toForm(p)); scrollTo(0, 0); }} aria-label={`Change ${p.name}`}>Change</button><button className="btn small ghost" disabled={!!busy} onClick={() => run("avail", () => save({ ...toForm(p), available: !p.available }))} aria-label={`${p.available ? "Mark not available" : "Mark available"}: ${p.name}`}>{p.available ? "Run out" : "Back in"}</button><button className="link" onClick={() => setSure(p.id)} aria-label={`Remove ${p.name}`}>Remove</button></div>}</li>)}</ul>
      : <div className="empty"><h2>Nothing listed yet</h2><p>Add what you sell, with a photo and a price. You don’t need a website.</p><button className="btn" onClick={add}>Add your first</button></div>}</section>
    {s.brand.status === "approved" && !!list?.length && <p><a href={`${SITE}/b/${s.brand.slug}#products`} target="_blank" rel="noopener">See them as a shopper</a></p>}</>;
}
