"use client";
import { back as rate, inr, pct, splitOrder, worth, type Offer, type Visit } from "@cashvapas/shared";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Leave } from "@/components/leave";
import { useUser } from "@cashvapas/web-ui/user";
import { api } from "@cashvapas/web-ui/api";
export function OfferPanel({ offer: o, sharedBy }: { offer: Offer; sharedBy?: string }) {
  const { user, who } = useUser(), router = useRouter(), path = usePathname();
  const [spend, setSpend] = useState(1000), [busy, setBusy] = useState(false), [msg, setMsg] = useState(""), [visit, setVisit] = useState<Visit>();
  const bps = user?.isMember ? o.memberBps : o.publicBps, r = o.brand.reward;
  const back = splitOrder(spend * 100, { reward: o.brand.reward, userBps: bps, sharerBps: 0, platformBps: 0, orderCapPaise: o.orderCapPaise }).cashback;
  async function shop() {
    if (busy) return;
    setBusy(true); setMsg("");
    try { if (r !== "none" && !(await who())) return router.push(`/login?next=${encodeURIComponent(path + (sharedBy ? `?r=${encodeURIComponent(sharedBy)}` : ""))}`); const v = await api.click(o.id, sharedBy); if (r === "none") location.assign(v.url); else setVisit(v); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }
  async function shareLink() {
    const me = await who().catch((e: Error) => { setMsg(e.message); }); if (me === undefined) return; if (!me) return router.push(`/login?next=${encodeURIComponent(path)}`);
    const url = `${location.origin}/b/${o.brand.slug}?r=${me.refCode}`;
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: o.brand.name, url });
      else { await navigator.clipboard.writeText(url); setMsg("Your link is copied."); }
    } catch (e) { if ((e as Error).name !== "AbortError") setMsg(`Copy your link: ${url}`); }
  }
  return <article className="offer">{visit && <Leave name={o.brand.name} visit={visit} reward={r} partner={o.brand.partner} close={() => setVisit(undefined)} />}<h2>{o.title}</h2>{o.details && <p>{o.details}</p>}
    {r === "none" ? <p>{o.brand.name} doesn’t give cashback through us. Going through this link costs you nothing extra and helps us run the site.</p> : <div className="calc"><label htmlFor={`s-${o.id}`}>If you spend <output>{inr(spend * 100)}</output></label>
      <input id={`s-${o.id}`} type="range" min={100} max={Math.min(10000, Math.round(o.orderCapPaise / 100) * 1.4)} step={50} value={spend} onChange={(e) => setSpend(+e.target.value)} />
      <p className="back" aria-live="polite"><b>{worth(back, r)}</b> {r === "points" ? "come" : "comes"} back to you</p></div>}
    <button className="btn big" onClick={shop} disabled={busy}>{busy ? "Opening the store…" : r === "none" ? `Shop at ${o.brand.name}` : user === null ? `Sign in and get ${rate(bps, r)}` : `Shop and get ${rate(bps, r)}`}</button>
    {o.sharerBps > 0 && <button className="link" onClick={shareLink}>Share it and earn {pct(o.sharerBps)} when a friend buys</button>}
    {msg && <p role="status">{msg}</p>}
    {r === "points" && <p className="soft">One point is worth one rupee. Swap your points for a gift card in your wallet.</p>}
    {o.brand.partner && r !== "none" && <p className="soft">The store pays us a commission and we share it with you. What it pays can differ by product.</p>}
    {r !== "none" && <dl>{!user?.isMember && o.memberBps > o.publicBps && <div><dt>With a campus email</dt><dd>{pct(o.memberBps)} back</dd></div>}
      <div><dt>Unlocks after</dt><dd>{o.holdDays} days</dd></div><div><dt>Counts on the first</dt><dd>{inr(o.orderCapPaise)} of each order</dd></div>
      {o.coupon && <div><dt>Code</dt><dd>{o.coupon}</dd></div>}{o.endsAt && <div><dt>Ends</dt><dd>{new Date(o.endsAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" })}</dd></div>}</dl>}
  </article>;
}
