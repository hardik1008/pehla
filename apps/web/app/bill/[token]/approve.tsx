"use client";
import { gives, inr, offerTerms, wouldGet, type BillPage } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { ItemLines } from "@cashvapas/web-ui/items";
import { useUser } from "@cashvapas/web-ui/user";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
/** A sale the seller typed in. Saying yes means "this is my bill", and never that it's been paid. */
export function Approve({ token }: { token: string }) {
  const { user, who } = useUser(), router = useRouter(), [b, setB] = useState<BillPage>(), [gone, setGone] = useState(""), [error, setError] = useState(""), [again, setAgain] = useState(0), [busy, setBusy] = useState(false);
  useEffect(() => { if (user === undefined) return; let on = true; api.bill(token).then((r) => { if (!on) return; if (r.orderId) return router.replace(`/orders/${r.orderId}`); setB(r); }, (e) => { if (on) (e.status >= 400 && e.status < 500 && e.status !== 429 ? setGone : setError)(e.message); }); return () => { on = false; }; }, [token, user?.id, user === undefined, again, router]);
  if (gone) return <section className="band"><div className="stall"><h1>This code can’t be used</h1><p>{gone}</p><Link href="/orders" className="btn">See your orders</Link></div></section>;
  if (!b) return <section className="band"><div className="stall"><h1>Check your bill</h1>{error ? <><p role="alert" className="error">{error}</p><button className="btn" onClick={() => { setError(""); setAgain(again + 1); }}>Try again</button></> : <p aria-busy>Loading your bill…</p>}</div></section>;
  const o = b.offer, member = !!user?.isMember;
  if (!o) return <section className="band"><div className="stall"><h1>{b.brand.name}</h1><h2>No cashback here right now</h2><p>The offer on this bill has closed. Pay the seller as usual; this purchase won’t earn anything.</p></div></section>;
  async function yes() {
    if (busy) return; setBusy(true); setError("");
    try { if (!(await who())) return router.push(`/login?next=${encodeURIComponent(`/bill/${token}`)}`); const { id } = await api.approveBill(token, o!.version); router.replace(`/orders/${id}`); }
    catch (x: any) { setError(x.message); setBusy(false); if (x.code === "terms_changed" || x.status === 404) setAgain((n) => n + 1); }
  }
  return <section className="band"><div className="stall"><div><h1>{b.brand.name}</h1><p className="soft">The seller made this bill for you</p></div>
    <div className="bigrate"><b>{inr(b.amountPaise)}</b><span>{o.title}, {gives(o, "cash", member)}</span></div>{b.items.length > 0 && <ItemLines items={b.items} />}{o.details && <p>{o.details}</p>}
    <p className="get">You get <b>{inr(wouldGet(o, b.amountPaise, member))}</b> once the seller confirms they have your money</p>{error && <p role="alert" className="error">{error}</p>}
    <button className="btn big" disabled={busy} onClick={yes}>{busy ? "One moment…" : user === null ? "Sign in to continue" : "Yes, this is my bill"}</button>
    <p className="soft">If anything looks wrong, don’t continue. Ask the seller to make a new one. You pay them yourself, as usual. Cashvapas doesn’t take this payment.</p>
    <dl>{offerTerms(o, { member, stall: true, items: b.items.map((i) => i.name) }).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div></section>;
}
