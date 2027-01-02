"use client";
import { back, inr, splitOrder, worth, type Offer, type Product } from "@cashvapas/shared";
import { useUser } from "@cashvapas/web-ui/user";
import { Terms } from "@/components/terms";
import { useShop } from "@/components/shop";
export function Buy({ p, offer: o }: { p: Product; offer: Offer }) {
  const { user } = useUser(), r = o.brand.reward, { shop, busy, msg, leave } = useShop({ offerId: o.id, productId: p.id, name: p.brand.name, reward: r, partner: p.brand.partner }), bps = user?.isMember ? o.memberBps : o.publicBps;
  const get = p.pricePaise !== null && r !== "none" ? splitOrder(p.pricePaise, { reward: r, userBps: bps, sharerBps: 0, platformBps: 0, orderCapPaise: o.orderCapPaise }).cashback : null;
  return <div className="offer">{leave}{get !== null && <p className="back"><b>{worth(get, r)}</b> comes back to you if you pay {inr(p.pricePaise!)}</p>}<Terms o={o} member={!!user?.isMember} />
    <button className="btn big" onClick={shop} disabled={busy}>{busy ? "Opening the store…" : r === "none" ? `Shop at ${p.brand.name}` : user === null ? `Sign in and get ${back(bps, r)}` : `Buy and get ${back(bps, r)}`}</button>{msg && <p role="status">{msg}</p>}
    <p className="soft">You pay {p.brand.name} directly. They set the price, and it may have changed since they listed it.</p></div>;
}
