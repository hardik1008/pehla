"use client";
import { basketItems, basketTotal, gives, inr, offerTerms, wouldGet, type Basket, type PlacePage } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { ItemPicker } from "@cashvapas/web-ui/items";
import { useUser } from "@cashvapas/web-ui/user";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
const MAX = 100_000;
/** Scanned at a counter: today's cashback, then the bill. Nothing here says anything has been paid. */
export function Bill({ code }: { code: string }) {
  const { user, who } = useUser(), router = useRouter(), kept = `bill:${code}`;
  const [p, setP] = useState<PlacePage>(), [gone, setGone] = useState(""), [error, setError] = useState(""), [again, setAgain] = useState(0), [rupees, setRupees] = useState(""), [basket, setBasket] = useState<Basket>({}), [picking, setPicking] = useState(false), [chosen, setChosen] = useState<string>(), [skipDrop, setSkipDrop] = useState(false), [busy, setBusy] = useState(false);
  // One key per attempt: a retry after a lost connection can't make two orders.
  const key = useRef<string>(undefined);
  useEffect(() => { let on = true; api.place(code).then((r) => { if (on) { setP(r); setError(""); } }, (e) => { if (on) (e.status === 404 || e.status === 400 ? setGone : setError)(e.message); }); return () => { on = false; }; }, [code, user?.id, again]);
  // What they typed before signing in.
  useEffect(() => { try { const was = JSON.parse(sessionStorage.getItem(kept) ?? "null"); sessionStorage.removeItem(kept); if (was) { setRupees(was.rupees); setChosen(was.offer); setBasket(was.basket ?? {}); setPicking(!!was.picking); } } catch { /* Private browsing: they type it again. */ } }, [kept]);
  if (gone) return <section className="band"><div className="stall"><h1>No cashback here</h1><p>{gone}</p><Link href="/" className="btn">See what’s selling</Link></div></section>;
  if (!p) return <section className="band"><div className="stall"><h1>Cashback at this stall</h1>{error ? <><p role="alert" className="error">{error}</p><button className="btn" onClick={() => { setError(""); setAgain(again + 1); }}>Try again</button></> : <p aria-busy>Looking up today’s cashback…</p>}</div></section>;
  const head = <div><h1>{p.brand.name}</h1><p className="soft">{p.place}</p></div>;
  if (p.waitingId) return <section className="band"><div className="stall">{head}<p>You already have an order waiting here. Finish or cancel it before you start another.</p><Link href={`/orders/${p.waitingId}`} className="btn big">Open your order</Link></div></section>;
  if (!p.offers.length) return <section className="band"><div className="stall">{head}<h2>No cashback here right now</h2><p>Pay the seller as usual. This purchase won’t earn anything.</p><Link href={`/b/${p.brand.slug}`} className="btn ghost">About {p.brand.name}</Link></div></section>;
  if (p.holdingDrop && !skipDrop) return <section className="band"><div className="stall">{head}<h2>You’re holding a drop place here</h2><p>To get the drop’s rate, order the way the drop says. Entering your bill here gives you the usual rate instead.</p><Link href={`/b/${p.brand.slug}`} className="btn big">Go to the drop</Link><button className="link" onClick={() => setSkipDrop(true)}>Use the usual rate</button></div></section>;
  const rate = (o: PlacePage["offers"][number]) => (user?.isMember ? o.memberBps : o.publicBps), best = p.offers.reduce((a, b) => (rate(b) > rate(a) ? b : a)), o = p.offers.find((x) => x.id === chosen) ?? best;
  // An offer on chosen items, or a seller who wants it, means picking from the list. The server checks every price again.
  const goods = o.productIds.length ? p.items.filter((g) => o.productIds.includes(g.id)) : p.items, must = p.itemsOnly || o.productIds.length > 0, byItem = must || (picking && goods.length > 0), inBasket = Object.fromEntries(Object.entries(basket).filter(([id]) => goods.some((g) => g.id === id)));
  const paise = byItem ? basketTotal(inBasket, goods) : Math.round(Number(rupees) * 100), ok = paise >= 100 && paise <= MAX * 100, low = ok && paise < o.minOrderPaise, get = ok ? wouldGet(o, paise, !!user?.isMember) : 0;
  async function send(e: React.FormEvent) {
    e.preventDefault(); if (busy) return; setBusy(true); setError("");
    try {
      if (!(await who())) { try { sessionStorage.setItem(kept, JSON.stringify({ rupees, offer: o.id, basket, picking: byItem })); } catch { /* See above. */ } return router.push(`/login?next=${encodeURIComponent(`/at/${code}`)}`); }
      key.current ??= crypto.randomUUID();
      const { id } = await api.placeOrder(code, { offerId: o.id, amountPaise: paise, key: key.current, version: o.version, ...(byItem && { items: basketItems(inBasket) }) }); router.replace(`/orders/${id}`); return;
    } catch (x: any) {
      if (x.status >= 400 && x.status < 500) key.current = undefined;
      setError(x.message); setBusy(false);
      // It changed while they were typing: show what is true now.
      if (["waiting", "price_changed", "item_gone", "terms_changed"].includes(x.code) || x.status === 404) setAgain((n) => n + 1);
    }
  }
  return <section className="band"><form className="stall" onSubmit={send}>{head}
    <div className="bigrate"><b>{gives(o, "cash", !!user?.isMember)}</b><span>{o.title}</span></div>
    {p.offers.length > 1 && <fieldset className="pick"><legend>Which offer?</legend>{p.offers.map((x) => <label key={x.id}><input type="radio" name="offer" checked={x.id === o.id} onChange={() => { key.current = undefined; setChosen(x.id); }} /><span><b>{x.title}</b>{gives(x, "cash", !!user?.isMember)}</span></label>)}</fieldset>}
    {o.details && <p>{o.details}</p>}
    {byItem ? goods.length ? <ItemPicker goods={goods} basket={inBasket} set={(b) => { key.current = undefined; setBasket(b); }} /> : <p className="note">Nothing on this list can be bought right now. Ask the seller.</p> : <div className="bill"><label htmlFor="bill">Your bill (₹)</label><input id="bill" type="number" inputMode="decimal" required min={1} max={MAX} step="0.01" value={rupees} onChange={(e) => { key.current = undefined; setRupees(e.target.value); }} /></div>}
    {!must && goods.length > 0 && <button type="button" className="link" onClick={() => { key.current = undefined; setPicking(!byItem); }}>{byItem ? "Type the amount instead" : "Pick what you’re buying instead"}</button>}
    <p aria-live="polite" className="get">{byItem && ok && <>Comes to <b>{inr(paise)}</b>. </>}{low ? `This offer starts at ${inr(o.minOrderPaise)}.` : ok ? <>You get <b>{inr(get)}</b> once the seller confirms</> : byItem ? "Add what you’re buying to see your cashback." : "Enter the full amount to see your cashback."}</p>
    {error && <p role="alert" className="error">{error}</p>}
    <button className="btn big" disabled={busy || low || (byItem && !ok)}>{busy ? "One moment…" : user === null ? "Sign in to continue" : "Continue"}</button>
    <p className="soft">You pay the seller yourself, as usual. Cashvapas doesn’t take this payment.</p>
    <dl>{offerTerms(o, { member: !!user?.isMember, stall: true, items: goods.map((g) => g.name) }).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></form></section>;
}
