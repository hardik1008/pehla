"use client";
import { inr, pct, splitOrder, type Offer, type Visit } from "@pehla/shared";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Leave } from "@/components/leave";
import { useUser } from "@pehla/web-ui/user";
import { api } from "@pehla/web-ui/api";
export function OfferPanel({ offer: o, sharedBy }: { offer: Offer; sharedBy?: string }) {
  const { user, who } = useUser(), router = useRouter(), path = usePathname();
  const [spend, setSpend] = useState(1000), [busy, setBusy] = useState(false), [msg, setMsg] = useState(""), [visit, setVisit] = useState<Visit>();
  const bps = user?.isMember ? o.memberBps : o.publicBps;
  const back = splitOrder(spend * 100, { userBps: bps, sharerBps: 0, platformBps: 0, orderCapPaise: o.orderCapPaise }).cashback;
  async function shop() {
    if (busy) return;
    setBusy(true); setMsg("");
    try { if (!(await who())) return router.push(`/login?next=${encodeURIComponent(path + (sharedBy ? `?r=${encodeURIComponent(sharedBy)}` : ""))}`); setVisit(await api.click(o.id, sharedBy)); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }
  async function shareLink() {
    const me = await who().catch((e: Error) => { setMsg(e.message); }); if (me === undefined) return; if (!me) return router.push(`/login?next=${encodeURIComponent(path)}`);
    const url = `${location.origin}/b/${o.brand.slug}?r=${me.refCode}`;
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: o.brand.name, url });
      else { await navigator.clipboard.writeText(url); setMsg("Your link is copied."); }
    } catch (e) { if ((e as Error).name !== "AbortError") setMsg(`Copy your link: ${url}`); }
  }
  return <article className="offer">{visit && <Leave name={o.brand.name} visit={visit} close={() => setVisit(undefined)} />}<h2>{o.title}</h2>{o.details && <p>{o.details}</p>}
    <div className="calc"><label htmlFor={`s-${o.id}`}>If you spend <output>{inr(spend * 100)}</output></label>
      <input id={`s-${o.id}`} type="range" min={100} max={Math.min(10000, Math.round(o.orderCapPaise / 100) * 1.4)} step={50} value={spend} onChange={(e) => setSpend(+e.target.value)} />
      <p className="back" aria-live="polite"><b>{inr(back)}</b> comes back to you</p></div>
    <button className="btn big" onClick={shop} disabled={busy}>{busy ? "Opening the store…" : user === null ? `Sign in and get ${pct(bps)} back` : `Shop and get ${pct(bps)} back`}</button>
    {o.sharerBps > 0 && <button className="link" onClick={shareLink}>Share it and earn {pct(o.sharerBps)} when a friend buys</button>}
    {msg && <p role="status">{msg}</p>}
    <dl>{!user?.isMember && o.memberBps > o.publicBps && <div><dt>With a campus email</dt><dd>{pct(o.memberBps)} back</dd></div>}
      <div><dt>Unlocks after</dt><dd>{o.holdDays} days</dd></div><div><dt>Counts on the first</dt><dd>{inr(o.orderCapPaise)} of each order</dd></div>
      {o.coupon && <div><dt>Code</dt><dd>{o.coupon}</dd></div>}{o.endsAt && <div><dt>Ends</dt><dd>{new Date(o.endsAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" })}</dd></div>}</dl>
  </article>;
}
