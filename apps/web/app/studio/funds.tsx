"use client";
import { inr, type Studio, type StudioOffer, type Topup } from "@cashvapas/shared";
import { useEffect, useState } from "react";
import { Field } from "@cashvapas/web-ui/form";
import { api } from "@cashvapas/web-ui/api";
const day = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
/** Adding money, and coming back from the payment page. */
export function Funds({ s, reload }: { s: Studio; reload: () => Promise<unknown> }) {
  const [rupees, setRupees] = useState("5000"), [list, setList] = useState<Topup[]>([]), [note, setNote] = useState<"checking" | "paid" | "waiting" | "closed">(), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const load = () => api.topups().then((r) => setList(r.topups), () => {});
  useEffect(() => {
    load();
    const id = new URLSearchParams(location.search).get("topup");
    if (!id) return;
    let stop = false;
    (async () => {
      setNote("checking");
      // The bank's word can take a few seconds to reach us after the payment page closes.
      for (let i = 0; i < 6 && !stop; i++) {
        const st = await api.checkTopup(id).then((r) => r.status, () => "open");
        if (stop) return;
        if (st !== "open") { setNote(st === "paid" ? "paid" : "closed"); break; }
        if (i === 5) setNote("waiting"); else await new Promise((ok) => setTimeout(ok, 2500));
      }
      if (!stop) { history.replaceState(null, "", location.pathname + location.hash); reload(); load(); }
    })();
    return () => { stop = true; };
  }, []);
  async function add(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try { location.href = (await api.startTopup(Math.round(+rupees * 100))).url; } catch (x) { setError((x as Error).message); setBusy(false); }
  }
  useEffect(() => { const back = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false); }; addEventListener("pageshow", back); return () => removeEventListener("pageshow", back); }, []);
  if (!s.pricing.topups) return <p className="soft">To add money, send a bank transfer and tell the Cashvapas team. They’ll credit it here.</p>;
  return <div><h2 style={{ marginBottom: 14 }}>Add money</h2>
    {note && <p role="status" className={note === "closed" ? "error" : "note"} style={{ marginBottom: 14 }}>{{ checking: "Checking your payment…", paid: "Your payment arrived. The money is ready to use.", waiting: "Your payment hasn’t reached us yet. If you paid, it will show here within a few minutes.", closed: "That payment didn’t go through. You haven’t been charged." }[note]}</p>}
    <form className="topup" onSubmit={add}><div className="split"><Field id="topup" label="Amount ₹"><input id="topup" type="number" required min={500} max={500000} step="1" value={rupees} onChange={(e) => setRupees(e.target.value)} /></Field><button className="btn" disabled={busy} style={{ minHeight: 50 }}>{busy ? "Opening…" : "Go to payment"}</button></div><p className="soft">Pay by UPI, card or net banking. At least ₹500.</p>
      {error && <p role="alert" className="error">{error}</p>}</form>
    {list.length > 0 && <ul className="rows">{list.map((t) => <li key={t.id}><div><b>{inr(t.amountPaise)}</b><span>{day(t.createdAt)}{t.returnedPaise > 0 && `, ${inr(t.returnedPaise)} was refunded`}</span></div><span>{t.status === "paid" ? "Added" : "Waiting for payment"}</span></li>)}</ul>}</div>;
}
export function Promote({ s, offers, reload }: { s: Studio; offers: StudioOffer[]; reload: () => Promise<unknown> }) {
  const [offerId, setOffer] = useState(offers[0]!.id), [days, setDays] = useState("7"), [open, setOpen] = useState(false), [error, setError] = useState(""), [busy, setBusy] = useState(false), cost = s.pricing.promoDayPaise * (+days || 0), now = s.promotions.filter((p) => new Date(p.endsAt) > new Date());
  async function buy(e: React.FormEvent) { e.preventDefault(); setBusy(true); setError(""); try { await api.promote(offerId, +days); setOpen(false); await reload(); } catch (x) { setError((x as Error).message); } finally { setBusy(false); } }
  if (!s.pricing.promoPlaces) return null;
  return <><div className="split" style={{ marginTop: 48 }}><h2>Sponsored places</h2><button className="btn" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? "Close" : "Sponsor an offer"}</button></div>
    <p>Put an offer at the top of the shop for {inr(s.pricing.promoDayPaise)} a day. Only {s.pricing.promoPlaces} are sold at a time, and each is marked “Sponsored”.</p>
    {open && <form className="offerform" onSubmit={buy}><Field id="p-offer" label="Offer"><select id="p-offer" value={offerId} onChange={(e) => setOffer(e.target.value)}>{offers.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}</select></Field><Field id="p-days" label="Days" hint="From 1 to 30"><input id="p-days" type="number" required min={1} max={30} value={days} onChange={(e) => setDays(e.target.value)} /></Field>
      <p className="note wide">{inr(cost)} leaves your funds now, and your place starts at once. There are no refunds, and time still counts if your offer hides because funds run out.</p>{error && <p role="alert" className="error wide">{error}</p>}<button className="btn big wide" disabled={busy}>{busy ? "One moment…" : `Pay ${inr(cost)}`}</button></form>}
    {now.length > 0 && <ul className="rows">{now.map((p) => <li key={p.offerId}><div><b>{offers.find((o) => o.id === p.offerId)?.title ?? "Your offer"}</b><span>At the top until {day(p.endsAt)}</span></div><span>{inr(p.amountPaise)}</span></li>)}</ul>}</>;
}
