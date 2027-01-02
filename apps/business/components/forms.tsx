"use client";
import { bpsForFlat, gives, inr, offerTerms, splitOrder, type StudioOffer, type StudioProduct } from "@cashvapas/shared";
import { useEffect, useRef, useState } from "react";
import { Field } from "@cashvapas/web-ui/form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useBusiness } from "./shell";
import { api } from "@cashvapas/web-ui/api";
export function NewOffer() {
  const { s, link, reload } = useBusiness(), router = useRouter();
  return <><div className="head"><h1>New offer</h1><p>Say how much cashback your buyers get. Our team checks it before it goes live.</p></div><OfferForm feeBps={s.pricing.feeBps} site={s.brand.websiteUrl} hand={link?.method === "manual" || !link} done={async () => { await reload(); router.push("/offers"); }} /></>;
}
export function EditOffer({ id }: { id: string }) {
  const { s, link, reload } = useBusiness(), router = useRouter(), o = s.offers.find((x) => x.id === id);
  if (!o) return <><div className="head"><h1>We can’t find that offer</h1></div><div className="panel"><Link className="btn" href="/offers">Go to offers</Link></div></>;
  return <><div className="head"><h1>Change offer</h1><p>{o.status === "live" || o.status === "paused" ? "A new budget or last day counts right away. If you change anything else, our team checks the offer again and it’s hidden until then. People who already visited keep the rate they saw." : "Our team checks it before it goes live."}</p></div><OfferForm feeBps={s.pricing.feeBps} site={s.brand.websiteUrl} hand={link?.method === "manual" || !link} old={o} done={async () => { await reload(); router.push("/offers"); }} /></>;
}
export function NewDrop() {
  const { s, reload } = useBusiness(), router = useRouter(), live = s.offers.filter((o) => o.status === "live");
  return <><div className="head"><h1>New drop</h1><p>A higher rate for your first buyers, for a short time.</p></div>{live.length ? <DropForm feeBps={s.pricing.feeBps} offers={live} done={async () => { await reload(); router.push("/offers"); }} /> : <div className="panel"><p>A drop needs a live offer first.</p><Link className="btn" href="/offers">Go to offers</Link></div>}</>;
}
function OfferForm({ site, feeBps, done, old, hand }: { /** A person checks each bill, so an offer can be for chosen items. */ hand: boolean; site: string; feeBps: number; done: () => void; old?: StudioOffer }) {
  const r = (n: number) => String(n / 100);
  const [f, set] = useState(old ? { title: old.title, details: old.details, landingUrl: old.landingUrl, coupon: old.coupon ?? "", pub: r(old.publicBps), mem: r(old.memberBps), shr: r(old.sharerBps), cap: r(old.orderCapPaise), hold: String(old.holdDays), budget: r(old.budgetPaise), min: old.minOrderPaise ? r(old.minOrderPaise) : "", flat: old.flatPaise ? r(old.flatPaise) : "", starts: old.startsAt ? new Date(+new Date(old.startsAt) + 330 * 60_000).toISOString().slice(0, 10) : "", ends: old.endsAt ? new Date(+new Date(old.endsAt) + 330 * 60_000).toISOString().slice(0, 10) : "" } : { title: "", details: "", landingUrl: site, coupon: "", pub: "10", mem: "15", shr: "5", cap: "5000", hold: "14", budget: "10000", min: "", flat: "", starts: "", ends: "" }), [fixed, setFixed] = useState(!!old?.flatPaise), [goods, setGoods] = useState<StudioProduct[]>([]), [only, setOnly] = useState<string[]>(old?.productIds ?? []), more = useRef<HTMLDetailsElement>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const on = (k: keyof typeof f) => (e: React.ChangeEvent<any>) => set({ ...f, [k]: e.target.value }), bp = (s: string) => Math.round(+s * 100);
  // Campus buyers never get less than everyone else.
  const pub = (e: React.ChangeEvent<HTMLInputElement>) => set({ ...f, pub: e.target.value, mem: +e.target.value > +f.mem ? e.target.value : f.mem });
  useEffect(() => { if (hand) api.studioProducts().then((x) => setGoods(x.products.filter((p) => p.state === "published")), () => {}); }, [hand]);
  const min = bp(f.min || "0"), flat = fixed && +f.flat > 0 ? bp(f.flat) : null, each = flat && min > 0 ? bpsForFlat(flat, min) : 0, sample = Math.max(500_00, min);
  const shape = { publicBps: each || bp(f.pub), memberBps: each || bp(f.mem), orderCapPaise: Math.max(1, bp(f.cap)), holdDays: +f.hold, minOrderPaise: min, flatPaise: flat, productIds: only, coupon: f.coupon || null, startsAt: f.starts ? `${f.starts}T00:00:00+05:30` : null, endsAt: f.ends ? `${f.ends}T23:59:59+05:30` : null };
  const most = splitOrder(sample, { userBps: shape.memberBps, sharerBps: bp(f.shr), platformBps: feeBps, orderCapPaise: shape.orderCapPaise, minOrderPaise: min, flatPaise: flat }), draft = useRef(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try { const o = { title: f.title, details: f.details, landingUrl: f.landingUrl, coupon: f.coupon, publicBps: bp(f.pub), memberBps: bp(f.mem), sharerBps: bp(f.shr), orderCapPaise: bp(f.cap), minOrderPaise: min, flatPaise: flat, productIds: only, draft: draft.current, startsAt: f.starts ? new Date(`${f.starts}T00:00:00+05:30`).toISOString() : null, holdDays: +f.hold, budgetPaise: bp(f.budget), ...(f.ends && { endsAt: new Date(`${f.ends}T23:59:59+05:30`).toISOString() }) }; await (old ? api.editOffer(old.id, o) : api.createOffer(o)); done(); }
    catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  }
  const num = (k: keyof typeof f, label: string, hint: string, min: number, max: number) => <Field id={k} label={label} hint={hint}><input id={k} type="number" required min={min} max={max} step="any" value={f[k]} onChange={on(k)} /></Field>;
  return <form className="panel" onSubmit={submit} onInvalidCapture={(e) => { if (more.current?.contains(e.target as Node)) more.current.open = true; }}><div className="offerform">
    <Field wide id="title" label="Title"><input id="title" required minLength={5} maxLength={80} value={f.title} onChange={on("title")} placeholder="Cashback on every order" /></Field>
    <div className="tabs wide" role="group" aria-label="What buyers get"><button type="button" aria-pressed={!fixed} onClick={() => setFixed(false)}>A share of the bill</button><button type="button" aria-pressed={fixed} onClick={() => setFixed(true)}>A fixed amount</button></div>
    {fixed ? <>{num("flat", "Cashback ₹", "The same on every order", 10, 1e5)}{num("min", "Smallest bill ₹", "A smaller bill earns nothing", 1, 1e7)}</> : <Field id="pub" label="Cashback %" hint="What buyers get back"><input id="pub" type="number" inputMode="decimal" required min={1} max={70} step="any" value={f.pub} onChange={pub} /></Field>}{num("budget", "Total budget ₹", "The offer hides when it’s used up", 500, 1e8)}
    <div className="worked wide"><p>On a {inr(sample)} order, at most:</p><dl><dt>Your buyer gets</dt><dd>{inr(most.cashback)}</dd></dl><dl><dt>You pay in all</dt><dd>{inr(most.cost)}</dd></dl><dl><dt>You keep</dt><dd>{inr(sample - most.cost)}</dd></dl><p>This counts {fixed ? "the fixed amount" : `the campus rate of ${f.mem || 0}%`}, a sharing reward of {f.shr || 0}% and our {feeBps / 100}% fee.</p></div>
    <details ref={more} open={!!old}><summary>More options</summary><div className="inner">{!fixed && <>{num("mem", "Campus rate %", "For verified campus emails", 1, 70)}<Field id="min" label="Smallest bill ₹" hint="Leave empty for any amount"><input id="min" type="number" inputMode="decimal" min={0} max={1e7} step="any" value={f.min} onChange={on("min")} /></Field></>}{num("shr", "Sharing reward %", "For whoever sent the buyer", 0, 70)}
    {num("cap", "Counts on the first ₹", "Limits your cost on big orders", 100, 1e7)}{num("hold", "Return window, days", "Cashback unlocks after this", 0, 90)}<Field id="starts" label="First day" hint="Leave empty to start once it’s approved"><input id="starts" type="date" value={f.starts} onChange={on("starts")} /></Field><Field id="ends" label="Last day" hint="Leave empty to keep it running"><input id="ends" type="date" value={f.ends} onChange={on("ends")} /></Field>
    <Field wide id="landing" label="Link shoppers land on"><input id="landing" type="url" required value={f.landingUrl} onChange={on("landingUrl")} /></Field>
    <Field wide id="det" label="Terms" hint="What counts and what doesn’t"><textarea id="det" rows={2} maxLength={600} value={f.details} onChange={on("details")} /></Field>
    {hand && goods.length > 0 && <fieldset className="plain wide"><legend>What it covers</legend><p className="soft">Tick items to limit the offer to them. Leave all of them empty to cover everything you sell.</p>{goods.map((g) => <label key={g.id} className="agree"><input type="checkbox" checked={only.includes(g.id)} onChange={(e) => setOnly((l) => e.target.checked ? [...l, g.id] : l.filter((x) => x !== g.id))} /><span>{g.name}{g.pricePaise === null && " (add a price first, or nobody can buy it at your stall)"}</span></label>)}</fieldset>}</div></details>
    <section className="preview wide" aria-label="What shoppers will see"><small>What shoppers will see</small><h3>{f.title || "Your title"}</h3><p className="gives">{gives(shape, "cash")}</p>{f.details && <p>{f.details}</p>}<dl className="recap">{offerTerms(shape, { items: goods.filter((g) => only.includes(g.id)).map((g) => g.name) }).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>
    {error && <p role="alert" className="error wide">{error}</p>}<button className="btn big wide" disabled={busy} onClick={() => { draft.current = false; }}>{busy ? "Saving…" : !old ? "Send for review" : ["draft", "rejected", "archived"].includes(old.status) ? "Send for review" : "Save"}</button>{(!old || ["draft", "rejected", "archived"].includes(old.status)) && <button className="btn ghost wide" disabled={busy} onClick={() => { draft.current = true; }}>Save as a draft</button>}</div></form>;
}

const localTime = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
function DropForm({ offers, feeBps, done }: { offers: StudioOffer[]; feeBps: number; done: () => void }) {
  const [f, set] = useState(() => ({ offerId: offers[0]!.id, rate: String(Math.min(70, offers[0]!.memberBps / 100 + 15)), slots: "50", start: localTime(new Date(Date.now() + 24 * 3600_000)), hours: "3" })), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const on = (k: keyof typeof f) => (e: React.ChangeEvent<any>) => set({ ...f, [k]: e.target.value }), o = offers.find((x) => x.id === f.offerId)!;
  const most = splitOrder(o.orderCapPaise, { userBps: Math.round(+f.rate * 100), sharerBps: o.sharerBps, platformBps: feeBps, orderCapPaise: o.orderCapPaise }).cost * +f.slots;
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    const start = new Date(f.start);
    try { await api.createDrop({ offerId: f.offerId, bps: Math.round(+f.rate * 100), slots: +f.slots, startsAt: start.toISOString(), endsAt: new Date(start.getTime() + +f.hours * 3600_000).toISOString() }); done(); } catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  }
  return <form className="panel" onSubmit={submit}><div className="offerform">
    <Field wide id="d-offer" label="Offer"><select id="d-offer" value={f.offerId} onChange={on("offerId")}>{offers.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></Field>
    <Field id="d-rate" label="Drop cashback %" hint={`Must beat your usual ${o.memberBps / 100}%`}><input id="d-rate" type="number" required min={1} max={70} step="any" value={f.rate} onChange={on("rate")} /></Field>
    <Field id="d-slots" label="Number of buyers" hint="From 5 to 1,000"><input id="d-slots" type="number" required min={5} max={1000} value={f.slots} onChange={on("slots")} /></Field>
    <Field id="d-start" label="Starts"><input id="d-start" type="datetime-local" required value={f.start} onChange={on("start")} /></Field>
    <Field id="d-hours" label="Lasts, hours"><input id="d-hours" type="number" required min={0.25} max={168} step="any" value={f.hours} onChange={on("hours")} /></Field>
    <p className="note wide">If every buyer places a very large order, this drop costs at most {inr(most)}. Keep enough funds to cover your likely orders.</p>
    {error && <p role="alert" className="error wide">{error}</p>}<button className="btn big wide" disabled={busy}>{busy ? "Saving…" : "Send for review"}</button></div></form>;
}
