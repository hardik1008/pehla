"use client";
import { gives, inr, pct, wouldGet, worth, type Offer } from "@cashvapas/shared";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useShop } from "@/components/shop";
import { Terms } from "@/components/terms";
import { useUser } from "@cashvapas/web-ui/user";
export function OfferPanel({ offer: o, sharedBy, items }: { offer: Offer; sharedBy?: string; items?: string[] }) {
  const { user, who } = useUser(), router = useRouter(), path = usePathname();
  const [spend, setSpend] = useState(1000), { shop, busy, msg, setMsg, leave } = useShop({ offerId: o.id, name: o.brand.name, reward: o.brand.reward, partner: o.brand.partner, sharedBy });
  const r = o.brand.reward, rate = gives(o, r, !!user?.isMember), back = wouldGet(o, spend * 100, !!user?.isMember, r);
  async function shareLink() {
    const me = await who().catch((e: Error) => { setMsg(e.message); }); if (me === undefined) return; if (!me) return router.push(`/login?next=${encodeURIComponent(path)}`);
    const url = `${location.origin}/b/${o.brand.slug}?r=${me.refCode}`;
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: o.brand.name, url });
      else { await navigator.clipboard.writeText(url); setMsg("Your link is copied."); }
    } catch (e) { if ((e as Error).name !== "AbortError") setMsg(`Copy your link: ${url}`); }
  }
  return <article className="offer">{leave}<h2>{o.title}</h2>{o.details && <p>{o.details}</p>}
    {r === "none" ? <p>{o.brand.name} doesn’t give cashback through us. Going through this link costs you nothing extra and helps us run the site.</p> : <div className="calc"><label htmlFor={`s-${o.id}`}>If you spend <output>{inr(spend * 100)}</output></label>
      <input id={`s-${o.id}`} type="range" min={100} max={Math.min(10000, Math.round(o.orderCapPaise / 100) * 1.4)} step={50} value={spend} onChange={(e) => setSpend(+e.target.value)} />
      <p className="back" aria-live="polite"><b>{worth(back, r)}</b> {r === "points" ? "come" : "comes"} back to you</p>{spend * 100 < o.minOrderPaise && <p className="soft">This offer starts at {inr(o.minOrderPaise)}.</p>}</div>}
    <Terms o={o} member={!!user?.isMember} items={items} />
    <button className="btn big" onClick={shop} disabled={busy}>{busy ? "Opening the store…" : r === "none" ? `Shop at ${o.brand.name}` : user === null ? `Sign in and get ${rate}` : `Shop and get ${rate}`}</button>
    {o.sharerBps > 0 && <button className="link" onClick={shareLink}>Share it and earn {pct(o.sharerBps)} when a friend buys</button>}
    {msg && <p role="status">{msg}</p>}
    {r === "points" && <p className="soft">One point is worth one rupee. Swap your points for a gift card in your wallet.</p>}
    {o.brand.partner && r !== "none" && <p className="soft">The store pays us a commission and we share it with you. What it pays can differ by product.</p>}
  </article>;
}
