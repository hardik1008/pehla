"use client";
import { CATEGORIES, PALETTES, type Category } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { Matchbox } from "@cashvapas/web-ui/art";
import { Field } from "@cashvapas/web-ui/form";
import { useEffect, useRef, useState } from "react";
const SELL = [["chat", "In chats", "On Instagram or WhatsApp"], ["person", "In person", "From a stall, a room or a shop"], ["site", "On my website", "Shopify, WooCommerce or any other"]] as const;
const STEPS = ["How you sell", "Your startup", "How it looks", "Check and send"];
const BLANK = { sell: "" as "" | (typeof SELL)[number][0], channel: "whatsapp" as "whatsapp" | "instagram", handle: "", url: "", name: "", tagline: "", category: "" as "" | Category, palette: 0, story: "", area: "", also: [] as (typeof SELL)[number][0][] };
const KIND = { chat: "chat", person: "person", site: "online" } as const;
type Draft = typeof BLANK;
const phone = (s: string) => s.replace(/\D/g, "").replace(/^(?:0|91)(?=[6-9]\d{9}$)/, "");
/** Where shoppers reach them. People who sell in chats or in person never have to find a link themselves. */
const linkOf = (d: Draft) => d.sell === "site" ? d.url.trim() : d.sell === "chat" && d.channel === "instagram" ? `https://instagram.com/${d.handle.trim().replace(/^@/, "")}` : `https://wa.me/91${phone(d.handle)}`;
/** A startup's first visit: four short steps, and no website needed. The answers stay on this device until they are sent. */
export function Start({ who, done, out }: { who: string; done: () => Promise<unknown>; out: () => void }) {
  const [d, setD] = useState(BLANK), [at, setAt] = useState(0), [error, setError] = useState(""), [busy, setBusy] = useState(false), [kept, setKept] = useState<"" | "saved" | "failed">(""), head = useRef<HTMLHeadingElement>(null), moved = useRef(false);
  // What they started, on this phone or another one.
  useEffect(() => { let on = true; api.draft().then(({ data }) => { if (!on || !data) return; const { at: n, ...was } = data as any; setD({ ...BLANK, ...was, also: Array.isArray(was.also) ? was.also : [] }); setAt(Math.min(3, Math.max(0, n | 0))); setKept("saved"); }, () => {}); return () => { on = false; }; }, []);
  const keep = (n: number) => api.saveDraft({ ...d, at: n }).then(() => setKept("saved"), () => setKept("failed"));
  const set = (x: Partial<Draft>) => setD((o) => ({ ...o, ...x }));
  const go = (n: number) => { setError(""); setAt(n); moved.current = true; keep(n); };
  useEffect(() => { if (moved.current) { head.current?.focus(); scrollTo(0, 0); } }, [at]);
  async function next(e: React.FormEvent) {
    e.preventDefault(); setError("");
    if (at === 0) {
      if (!d.sell) return setError("Choose how you sell.");
      if (d.sell !== "site" && (d.sell === "person" || d.channel === "whatsapp") && !/^[6-9]\d{9}$/.test(phone(d.handle))) return setError("Enter a 10-digit mobile number.");
      if (d.sell === "chat" && d.channel === "instagram" && !/^@?[\w.]{1,30}$/.test(d.handle.trim())) return setError("Enter your Instagram username, without spaces.");
    }
    if (at < 3) return go(at + 1);
    setBusy(true);
    try { await api.createBrand({ name: d.name, tagline: d.tagline, story: d.story, category: d.category, palette: d.palette, websiteUrl: linkOf(d), sells: [...new Set([d.sell, ...d.also].filter(Boolean).map((x) => KIND[x as keyof typeof KIND]))] });
      // The same way to reach them goes on their page. They can change it there, so a slip here doesn't undo the application.
      await api.setContact({ sells: [...new Set([d.sell, ...d.also].filter(Boolean).map((x) => KIND[x as keyof typeof KIND]))], phone: null, whatsapp: d.sell === "person" || (d.sell === "chat" && d.channel === "whatsapp") ? d.handle : null, instagram: d.sell === "chat" && d.channel === "instagram" ? d.handle : null, contactEmail: null, serviceArea: d.area, hours: null, billBy: "any" }).catch(() => {});
      await done(); }
    catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  }
  const text = (k: "name" | "tagline" | "handle" | "url" | "story" | "area") => ({ id: k, value: d[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set({ [k]: e.target.value }) });
  return <main id="main" className="start"><div className="head"><span className="wordmark">Cashvapas<small>Business</small></span><button className="link" onClick={out}>Sign out</button></div>
    <div className="progress"><b>Step {at + 1} of 4</b>{kept && <span role="status" className={kept === "failed" ? "error" : "soft"}>{kept === "failed" ? "We couldn’t save your answers just now" : "Saved. You can finish on any device"}</span>}<div aria-hidden>{STEPS.map((s, i) => <i key={s} className={i <= at ? "on" : ""} />)}</div></div>
    <div className="ask"><form onSubmit={next}><h1 ref={head} tabIndex={-1} style={{ outline: "none" }}>{["How do you sell?", "Tell us about your startup", "Make it yours", "Ready to send?"][at]}</h1>
      {at === 0 && <><p>Pick the one you use most. You can change it later, and you don’t need a website.</p>
        <div className="ways three" role="radiogroup" aria-label="How do you sell?">{SELL.map(([id, name, about]) => <label key={id} className="way"><input type="radio" name="sell" checked={d.sell === id} onChange={() => set({ sell: id, handle: "" })} />{name}<small>{about}</small></label>)}</div>
        {d.sell === "chat" && <div className="tabs" role="group" aria-label="Where you chat">{([["whatsapp", "WhatsApp"], ["instagram", "Instagram"]] as const).map(([id, name]) => <button key={id} type="button" aria-pressed={d.channel === id} onClick={() => set({ channel: id, handle: "" })}>{name}</button>)}</div>}
        {d.sell === "chat" && d.channel === "instagram" ? <Field id="handle" label="Instagram username"><input {...text("handle")} required autoCapitalize="none" /></Field>
          : (d.sell === "chat" || d.sell === "person") && <Field id="handle" label="WhatsApp number" hint="Shoppers use this to reach you, so it’s shown to them."><input {...text("handle")} required type="tel" inputMode="tel" autoComplete="tel-national" /></Field>}
        {d.sell === "person" && <p className="note">Your customer opens your page on Cashvapas and shows you a six-letter code. You enter it with what they paid, and they get their cashback.</p>}
        {d.sell === "site" && <Field id="url" label="Your website’s address"><input {...text("url")} type="url" required placeholder="https://" /></Field>}
        {d.sell && <fieldset className="plain"><legend>Do you also sell another way?</legend>{SELL.filter(([id]) => id !== d.sell).map(([id, name]) => <label key={id} className="agree"><input type="checkbox" checked={d.also.includes(id)} onChange={(e) => set({ also: e.target.checked ? [...d.also, id] : d.also.filter((x) => x !== id) })} /><span>{name}</span></label>)}</fieldset>}</>}
      {at === 1 && <><Field id="name" label="Startup name"><input {...text("name")} required minLength={2} maxLength={40} /></Field>
        <Field id="tagline" label="What you sell, in one line" hint={`Shown under your name. ${80 - d.tagline.length} characters left.`}><input {...text("tagline")} required minLength={5} maxLength={80} /></Field>
        <Field id="cat" label="Category"><select id="cat" required value={d.category} onChange={(e) => set({ category: e.target.value as Category })}><option value="" disabled>Choose one</option>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field id="area" label="Where you deliver or meet (optional)" hint="Like North campus and hostels 1 to 6"><input {...text("area")} maxLength={120} /></Field></>}
      {at === 2 && <><p>This is your label. Every customer gets one with their own number on it.</p><fieldset><legend>Label colour</legend>{PALETTES.map((p, i) => <label key={i} className="swatch" style={{ background: p.ground }}><input type="radio" name="palette" checked={d.palette === i} onChange={() => set({ palette: i })} aria-label={`Colour ${i + 1}`} /></label>)}</fieldset>
        <Field id="story" label="Your story (optional)" hint="Why you started, and what makes it good. You can add photos after this."><textarea {...text("story")} rows={5} maxLength={1500} /></Field></>}
      {at === 3 && <><dl className="recap">{[["Startup", d.name], ["Sells", d.tagline], ["Category", CATEGORIES.find((c) => c.id === d.category)?.name], ["Shoppers reach you at", linkOf(d).replace("https://", "")], ["Your account", who]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <p>Our team checks every startup before shoppers see it. While you wait, you can set up your first offer.</p><p>Listing is free. You pay only when an order comes in.</p></>}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="back"><button className="btn" disabled={busy}>{busy ? "Sending…" : at < 3 ? "Continue" : "Send for review"}</button>{at > 0 && <button type="button" className="link" onClick={() => go(at - 1)}>Back</button>}{at > 0 && <button type="button" className="link" onClick={() => keep(at)}>Save for later</button>}</div></form>
      <Matchbox brand={{ category: d.category || "food", palette: d.palette, name: d.name || "Your name" }} /></div></main>;
}
