"use client";
import type { Hours, StudioPlace } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useConfirm } from "@cashvapas/web-ui/confirm";
import { HoursField } from "@cashvapas/web-ui/hours";
import { Field, Switch } from "@cashvapas/web-ui/form";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Qr } from "./qr";
import { SITE, standing, useBusiness } from "./shell";
const address = (code: string) => `${SITE}/at/${code}`;
/** A printed code can't be changed, so anything that isn't the real address has to say so. */
const TEST = !SITE.startsWith("https://");
function usePlaces() {
  const [d, setD] = useState<{ places: StudioPlace[]; max: number }>(), [error, setError] = useState("");
  const load = useCallback(() => api.places().then((r) => { setD(r); setError(""); }, (e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  return { d, error, setError, load };
}
const Failed = ({ error, again }: { error: string; again: () => void }) => <div className="panel"><p role="alert" className="error">{error}</p><button className="btn" onClick={again}>Try again</button></div>;
const TestNote = () => <div className="call bad"><p><b>Don’t print these for customers yet.</b> They point to a test address ({SITE.replace(/^https?:\/\//, "")}), and a printed code can’t be changed later.</p></div>;
/** The owner's stalls, counters and hostels, each with its own permanent code. */
export function Places() {
  const { s, link } = useBusiness(), { d, error, setError, load } = usePlaces(), at = standing({ s, link }), [name, setName] = useState(""), [edit, setEdit] = useState<{ id: string; name: string; address: string; hours: Hours | null; listed: boolean }>(), [swap, setSwap] = useState<string>(), guard = useConfirm(), [busy, setBusy] = useState(false), [said, setSaid] = useState("");
  const run = async (f: () => Promise<unknown>, done: string) => { setBusy(true); setError(""); setSaid(""); try { await guard(f); setSaid(done); setEdit(undefined); setSwap(undefined); await load(); return true; } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const head = <div className="head"><h1>QR codes</h1><p>Put one wherever you sell. Customers scan it, enter their bill and pay you as usual. The order shows up under Orders for you to confirm.</p></div>;
  if (!d) return <>{head}{error ? <Failed error={error} again={load} /> : <p aria-busy>Loading your QR codes…</p>}</>;
  const active = d.places.filter((p) => p.active).length;
  return <>{head}{error && <p role="alert" className="error">{error}</p>}{said && <p role="status" className="good">{said}</p>}{TEST && <TestNote />}
    {at.tone !== "good" && <div className="call"><p><b>No cashback right now.</b> Anyone who scans sees that there’s no offer, until this is sorted: {at.tag.toLowerCase()}.</p><Link className="btn small ghost" href={at.href ?? "/"}>{at.act ?? "See why"}</Link></div>}
    {d.places.length > 0 && <section className="panel"><div className="split"><h2>Your places</h2><span className="soft">{active} of {d.max} in use</span></div><ul className="places">{d.places.map((p) => <li key={p.id} className={p.active ? "" : "off"}>
      <Qr value={address(p.code)} label={`QR code for ${p.name}`} />
      {edit?.id === p.id ? <form className="topup" onSubmit={(e) => { e.preventDefault(); run(() => api.editPlace(p.id, { name: edit.name, address: edit.address, hours: edit.hours, listed: edit.listed }), "Saved. Codes you’ve already printed still work."); }}><Field id="rename" label="Name"><input id="rename" required autoFocus minLength={2} maxLength={40} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field><Field id="where" label="Address" hint="Where to find you, like Gate 2, opposite the library"><input id="where" maxLength={200} value={edit.address} onChange={(e) => setEdit({ ...edit, address: e.target.value })} /></Field><div className="field"><b>Hours here</b><HoursField value={edit.hours} set={(hours) => setEdit({ ...edit, hours })} /></div><Switch name="Show it on my page" about="Shoppers see the name, address and hours. They never see the code." on={edit.listed} onChange={() => setEdit({ ...edit, listed: !edit.listed })} /><div className="acts"><button type="button" className="btn small ghost" onClick={() => setEdit(undefined)}>Back</button><button className="btn small" disabled={busy}>Save</button></div></form>
        : <div><h3>{p.name}</h3><p className="soft">{p.active ? p.orders === 0 ? "No orders yet" : p.orders === 1 ? "1 order" : `${p.orders} orders` : "Switched off. Scanning it shows no offer."}{p.listed && ". On your page"}{p.oldCodes > 0 && `. Code changed on ${new Date(p.codeAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`}</p>{p.address && <p className="soft">{p.address}</p>}
          <div className="acts">{p.active && <Link className="btn small" href={`/places/${p.id}`} aria-label={`Print the code for ${p.name}`}>Print</Link>}<button className="btn small ghost" disabled={busy} aria-label={`Change ${p.name}`} onClick={() => setEdit({ id: p.id, name: p.name, address: p.address, hours: p.hours, listed: p.listed })}>Change</button><button className="btn small ghost" disabled={busy} aria-label={`Switch ${p.active ? "off" : "on"} ${p.name}`} onClick={() => run(() => api.editPlace(p.id, { active: !p.active }), p.active ? `${p.name} is off. You can switch it on again, and its printed code will work.` : `${p.name} is on again.`)}>{p.active ? "Switch off" : "Switch on"}</button><button className="link" disabled={busy} aria-label={`Replace the code for ${p.name}`} onClick={() => setSwap(p.id)}>Replace code</button></div>{p.active && <p><a href={address(p.code)} target="_blank" rel="noreferrer" aria-label={`See what customers see at ${p.name}`}>See what customers see</a></p>}{swap === p.id && <div className="report" style={{ marginTop: 12, textAlign: "left" }}><p>Use this if the code was copied or someone is misusing it. Every printed copy stops working at once, and can’t be turned back on. Orders already made aren’t affected.</p><div className="acts" style={{ justifyContent: "flex-start" }}><button className="btn small ghost" onClick={() => setSwap(undefined)}>Keep it</button><button className="btn small" autoFocus disabled={busy} onClick={() => run(() => api.newPlaceCode(p.id), `${p.name} has a new code. Print it and take down the old one.`)}>Replace it</button></div></div>}</div>}</li>)}</ul></section>}
    <section className="panel"><h2>{d.places.length ? "Add another place" : "Add your first place"}</h2>{active >= d.max ? <p>You’re using all {d.max}. Switch one off to add another.</p>
      : <form className="topup" onSubmit={async (e) => { e.preventDefault(); const n = name.trim(); if (await run(() => api.addPlace(n), `${n} is ready to print.`)) setName((x) => x.trim() === n ? "" : x); }}><Field id="place" label="Where is it?" hint="Like Main gate or Hostel 4. Customers see this name when they scan."><input id="place" required minLength={2} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></Field><div><button className="btn" disabled={busy}>{busy ? "One moment…" : "Make a QR code"}</button></div></form>}</section></>;
}
/** One sheet of paper. It says nothing about rates, because those change and paper doesn't. */
export function Poster({ id }: { id: string }) {
  const { s } = useBusiness(), { d, error, load } = usePlaces(), p = d?.places.find((x) => x.id === id);
  if (!p?.active) return <><div className="head"><h1>Print a QR code</h1></div>{error ? <Failed error={error} again={load} /> : !d ? <p aria-busy>Loading your QR code…</p> : <section className="panel"><p>{p ? "This code is switched off, so it can’t be printed." : "We can’t find that QR code."}</p><Link className="btn" href="/places">See your QR codes</Link></section>}</>;
  return <><div className="head noprint"><h1>{p.name}</h1><div className="acts"><Link className="btn ghost" href="/places">Back</Link><button className="btn" onClick={() => print()}>Print</button></div><p>Scan it with your own phone before you put it up. To keep a copy, choose “Save as PDF” when you print.</p></div>{TEST && <div className="noprint"><TestNote /></div>}
    <article className="poster" aria-label="What gets printed"><p className="wordmark">Cashvapas</p><p className="shop">{s.brand.name}</p><p className="line">Scan before you pay</p><Qr value={address(p.code)} label={`QR code for ${s.brand.name}, ${p.name}`} />
      <ol><li>Scan to see today’s cashback</li><li>Enter your bill</li><li>Pay the seller as usual</li></ol><p className="foot">{p.name}{TEST && <b>Test code. Not for customers.</b>}</p></article></>;
}
