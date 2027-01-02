"use client";
import { inr, pct, type Sharing } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { Copy } from "@cashvapas/web-ui/form";
import { useRequireUser } from "@cashvapas/web-ui/user";
import Link from "next/link";
import { useEffect, useState } from "react";
const n = (x: number, what: string) => `${x} ${what}${x === 1 ? "" : "s"}`;
export default function SharingPage() {
  const user = useRequireUser(), [d, setD] = useState<Sharing>(), [error, setError] = useState("");
  useEffect(() => { if (user) api.sharing().then(setD, (e) => setError(e.message)); }, [user?.id]);
  if (!user || !d) return <section className="band"><h1>Sharing rewards</h1>{error ? <p role="alert" className="error">{error}</p> : <p aria-busy>Loading…</p>}</section>;
  return <section className="band"><div className="column"><h1>Sharing rewards</h1><p>Send a friend your link to a startup. If they buy, you earn what that startup offers for sharing, once their return window closes. We never tell you who bought, or what.</p>
    {d.startups.length ? <><dl className="stats" style={{ marginTop: 28 }}><div><dt>Visits</dt><dd>{d.visits}</dd></div><div><dt>Orders</dt><dd>{d.orders}</dd></div><div><dt>On its way</dt><dd>{inr(d.pendingPaise)}</dd></div><div><dt>Earned</dt><dd>{inr(d.earnedPaise)}</dd></div></dl>
      <h2>Your links</h2><ul className="links">{d.startups.map((s) => <li key={s.brand.slug}><div className="split"><b><Link href={`/b/${s.brand.slug}`}>{s.brand.name}</Link></b><b>{inr(s.earnedPaise + s.pendingPaise)}</b></div><p className="soft">{n(s.visits, "visit")}, {n(s.orders, "order")}{s.undone > 0 && `, ${s.undone} returned`}. {s.open && s.sharerBps ? `Pays you ${pct(s.sharerBps)} now.` : "Not paying for sharing right now."}</p>{s.open && !!s.sharerBps && <Copy label={`Your link to ${s.brand.name}`} value={`${location.origin}/b/${s.brand.slug}?r=${user.refCode}`} />}</li>)}</ul></>
      : <div className="empty" style={{ marginTop: 28 }}><p>You haven’t shared anything yet. Open a startup and tap “Share it and earn”. Startups you share show up here after someone opens your link.</p><Link className="btn" href="/explore">Find something to share</Link></div>}</div></section>;
}
