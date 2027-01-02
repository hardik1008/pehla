"use client";
import type { Review } from "@cashvapas/shared";
import { useCallback, useEffect, useState } from "react";
import { imageUrl, Star } from "@cashvapas/web-ui/art";
import { Copy, Field, Switch } from "@cashvapas/web-ui/form";
import { api } from "@cashvapas/web-ui/api";
import { CATEGORIES, PALETTES, type Category } from "@cashvapas/shared";
import { Listed, Reach } from "./publish";
import { SITE, useBusiness } from "./shell";
export function PageTab() {
  const { s: { brand: b }, reload } = useBusiness(), [error, setError] = useState(""), [busy, setBusy] = useState(false), [reviews, setReviews] = useState<Review[]>([]), [at, setAt] = useState<string>(), [reply, setReply] = useState("");
  const load = useCallback(() => { api.brand(b.slug).then((d) => setReviews(d.reviews), () => {}); }, [b.slug]);
  useEffect(load, [load]);
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setError(""); try { await f(); await reload(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const url = `${SITE}/b/${b.slug}/traction`, seen = b.status === "approved" && b.listing === "published";
  return <><div className="head"><h1>Your page</h1>{seen && <a className="btn ghost" href={`${SITE}/b/${b.slug}`} target="_blank" rel="noopener">See it as a shopper</a>}</div>{error && <p role="alert" className="error">{error}</p>}
    <section className="panel"><div className="split"><h2>Photos</h2><label className="btn" style={{ position: "relative", overflow: "hidden" }}>{busy ? "Uploading…" : "Add photos"}<input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr" disabled={busy} onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; run(async () => { for (const f of files) await api.addPhoto(f); }); }} /></label></div>
    <p>Square photos of the product work best. The first one is what shoppers see in the list.</p>
    {b.photos.length > 0 && <ul className="album">{b.photos.map((id, i) => <li key={id}><img className="photo" src={imageUrl(id, true)} alt={`Photo ${i + 1}`} /><div className="split">{i ? <button className="link" disabled={busy} onClick={() => run(() => api.arrangePhotos([id, ...b.photos.filter((p) => p !== id)]))}>Use first</button> : <span className="soft">Main photo</span>}<button className="link" disabled={busy} onClick={() => run(() => api.arrangePhotos(b.photos.filter((p) => p !== id), id))}>Remove</button></div></li>)}</ul>}</section>
    <Listed /><Details /><Reach />
    {seen && <section className="panel"><h2>Share your page</h2><p>Put this link in your bio, in your chats or on a poster.</p><Copy label="Link to your page" value={`${SITE}/b/${b.slug}`} /></section>}
    <section className="panel"><h2>Numbers you can show investors</h2><p>A page with your orders, buyers and repeat rate from Cashvapas. We count them, so people can trust them.</p>
    <Switch name="Share my numbers" about="Anyone with the link can see them" on={b.traction} onChange={() => run(() => api.shareTraction(!b.traction))} />{b.traction && <><Copy label="Link to your numbers" value={url} /><a href={url} target="_blank" rel="noopener" className="link">See the page</a></>}</section>
    <section className="panel"><h2>Reviews</h2>{reviews.length ? <ul className="reviews">{reviews.map((r) => <li key={r.id}><div className="split"><span className="stars" role="img" aria-label={`${r.rating} out of 5`}>{Array.from({ length: r.rating }, (_, i) => <Star key={i} size={18} />)}</span><span className="soft">Customer {r.number}</span></div>{r.body && <p>{r.body}</p>}{r.reply ? <p className="reply">{r.reply}</p> : at === r.id ? <form className="report" onSubmit={(e) => { e.preventDefault(); run(async () => { await api.replyReview(r.id, reply); setAt(undefined); setReply(""); setReviews((l) => l.map((x) => x.id === r.id ? { ...x, reply } : x)); }); }}><label htmlFor="reply">Your reply, shown to everyone</label><textarea id="reply" autoFocus required rows={2} maxLength={500} value={reply} onChange={(e) => setReply(e.target.value)} /><div className="acts"><button className="btn small" disabled={busy}>Post reply</button></div></form> : <button className="link" onClick={() => setAt(r.id)}>Reply</button>}</li>)}</ul> : <p>No reviews yet. Buyers can review you after they order.</p>}</section></>;
}
/** The name and the link are what our team checked, so a new one waits for them. The rest changes at once. */
function Details() {
  const { s: { brand: b }, reload } = useBusiness(), fresh = () => ({ name: b.asked?.name ?? b.name, tagline: b.tagline, category: b.category as Category, palette: b.palette, story: b.story, websiteUrl: b.asked?.websiteUrl ?? b.websiteUrl });
  const [f, setF] = useState<ReturnType<typeof fresh>>(), [error, setError] = useState(""), [busy, setBusy] = useState(false), set = (k: string) => (e: React.ChangeEvent<any>) => setF({ ...f!, [k]: e.target.value });
  async function save(e: React.FormEvent) { e.preventDefault(); setBusy(true); setError(""); try { await api.editBrand(f); await reload(); setF(undefined); } catch (x) { setError((x as Error).message); } finally { setBusy(false); } }
  if (!f) return <section className="panel"><div className="split"><h2>Details</h2>{b.status !== "suspended" && <button className="btn small ghost" onClick={() => setF(fresh())}>Change</button>}</div>
    {b.asked && <p role="status" className="note">Our team is checking your new {b.asked.name && b.asked.websiteUrl ? `name, ${b.asked.name}, and your new link` : b.asked.name ? `name, ${b.asked.name}` : "link"}. Shoppers see the old {b.asked.name && b.asked.websiteUrl ? "ones" : "one"} until then.</p>}
    <dl className="recap">{[["Name", b.name], ["In one line", b.tagline], ["Category", CATEGORIES.find((c) => c.id === b.category)?.name], ["Shoppers reach you at", b.websiteUrl.replace("https://", "")], ["Story", b.story || "Not written yet"]].map(([k, v]) => <div key={k} className={k === "Story" ? "long" : undefined}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>;
  return <form className="panel" onSubmit={save}><h2>Change your details</h2>
    <Field id="b-name" label="Name" hint={b.status === "approved" ? "Our team checks a new name first." : undefined}><input id="b-name" required minLength={2} maxLength={40} value={f.name} onChange={set("name")} /></Field>
    <Field id="b-tag" label="What you sell, in one line"><input id="b-tag" required minLength={5} maxLength={80} value={f.tagline} onChange={set("tagline")} /></Field>
    <Field id="b-cat" label="Category"><select id="b-cat" value={f.category} onChange={set("category")}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
    <Field id="b-url" label="Link where shoppers reach you" hint={b.status === "approved" ? "Our team checks a new link first. Your offers keep their own links: change those under Offers." : "Your offers keep their own links."}><input id="b-url" type="url" required value={f.websiteUrl} onChange={set("websiteUrl")} /></Field>
    <Field id="b-story" label="Your story" hint="Why you started, and what makes it good"><textarea id="b-story" rows={6} maxLength={1500} value={f.story} onChange={set("story")} /></Field>
    <fieldset style={{ border: 0, padding: 0, margin: 0 }}><legend>Label colour</legend>{PALETTES.map((p, i) => <label key={i} className="swatch" style={{ background: p.ground }}><input type="radio" name="palette" checked={f.palette === i} onChange={() => setF({ ...f, palette: i })} aria-label={`Colour ${i + 1}`} /></label>)}</fieldset>
    {error && <p role="alert" className="error">{error}</p>}<div className="back"><button className="btn" disabled={busy}>{busy ? "Saving…" : "Save"}</button><button type="button" className="link" onClick={() => setF(undefined)}>Cancel</button></div></form>;
}
