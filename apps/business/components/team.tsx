"use client";
import { inr, type BrandTeam } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useConfirm } from "@cashvapas/web-ui/confirm";
import { Field } from "@cashvapas/web-ui/form";
import { useCallback, useEffect, useState } from "react";
import { useBusiness } from "./shell";
const when = (s: string) => new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const DID: Record<string, string> = { "sale.added": "Added a sale", "sale.returned": "Marked a sale returned", "member.invited": "Sent an invitation", "member.joined": "Joined the team", "member.declined": "Declined the invitation", "member.removed": "Removed someone", "member.left": "Left the team", "sale.started": "Made a bill", "sale.handed": "Handed over an order", "offer.added": "Added an offer", "offer.changed": "Changed an offer", "offer.live": "Switched on an offer", "offer.paused": "Paused an offer", "offer.archived": "Put away an offer", "place.added": "Added a QR code", "place.changed": "Changed a QR code", "place.code": "Replaced a QR code", "page.details": "Changed your details", "page.contact": "Changed contact and hours", "page.published": "Published your page", "page.hidden": "Hid your page", "page.archived": "Put away your page", "page.sent": "Sent your startup to us", "store.connected": "Changed how you take orders", "money.takeout": "Asked to take out money", "items.changed": "Changed a product" };
/** Who can enter sales for this startup, and who did what. Only the owner sees it. */
export function Team() {
  const { s } = useBusiness(), guard = useConfirm(), [d, setD] = useState<BrandTeam>(), [email, setEmail] = useState(""), [asked, setAsked] = useState(""), [out, setOut] = useState<string>(), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const load = useCallback(() => api.team().then(setD, (e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const run = async (f: () => Promise<unknown>, then?: () => void) => { setBusy(true); setError(""); setAsked(""); try { await guard(f); then?.(); await load(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  return <><div className="head"><h1>Team</h1><p>People you add can enter sales, look up orders and mark returns. They can’t see your money, your offers or your settings.</p></div>
    {error && <p role="alert" className="error">{error}</p>}
    <section className="panel"><h2>Add someone</h2><form className="topup" onSubmit={(e) => { e.preventDefault(); const who = email.trim(); run(() => api.invite(who), () => { setAsked(who); setEmail(""); }); }}>
      <Field id="who" label="Their email" hint="They sign in here with this address and accept. They won’t earn cashback at your startup while they’re on your team."><input id="who" type="email" required maxLength={200} autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      <div><button className="btn" disabled={busy}>{busy ? "One moment…" : "Send invitation"}</button></div></form>
      {asked && <p role="status" className="good">Invitation ready. Ask {asked} to sign in to Cashvapas Business.</p>}</section>
    {!d ? !error && <p aria-busy>Loading your team…</p> : <>
      <section className="panel"><h2>People</h2><ul className="rows"><li><div><b>You</b><span>Owner of {s.brand.name}</span></div></li>{d.people.map((p) => <li key={p.id} style={out === p.id ? { display: "block" } : undefined}><div><b style={{ overflowWrap: "anywhere" }}>{p.email}</b><span>{p.joinedAt ? `Enters sales since ${when(p.joinedAt)}` : "Hasn’t accepted yet"}</span></div>
        {out === p.id ? <div className="report" style={{ marginTop: 12, textAlign: "left" }}><p>{p.joinedAt ? "They lose access right away. Sales they entered stay." : "They won’t be able to accept any more."}</p><div className="acts"><button className="btn small ghost" onClick={() => setOut(undefined)}>Back</button><button className="btn small" autoFocus disabled={busy} onClick={() => run(() => api.removeMember(p.id), () => setOut(undefined))}>Remove</button></div></div>
          : <button className="btn small ghost" disabled={busy} aria-label={`Remove ${p.email}`} onClick={() => setOut(p.id)}>Remove</button>}</li>)}</ul></section>
      <section className="panel"><h2>What happened</h2>{d.activity.length ? <ul className="rows">{d.activity.map((a) => <li key={a.id}><div><b>{DID[a.action] ?? a.action}</b><span>{[a.orderRef && `${a.orderRef}, ${inr(a.amountPaise ?? 0)}`, a.person, a.data.title ?? a.data.name, a.action !== "sale.added" && a.data.pricePaise && `now ${inr(a.data.pricePaise)}`, a.data.amountPaise && inr(a.data.amountPaise), a.data.upi && `to ${a.data.upi}`].filter(Boolean).join(", ")}</span></div><div style={{ textAlign: "right" }}><span style={{ overflowWrap: "anywhere" }}>{a.who}</span><span>{when(a.at)}</span></div></li>)}</ul> : <p>Sales entered by hand, and changes to your offers, prices, QR codes, money and team, show up here. Nobody can edit this list.</p>}</section></>}</>;
}
