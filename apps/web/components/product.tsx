import { gives, inr, pct, type Product } from "@cashvapas/shared";
import { imageUrl, Label } from "@cashvapas/web-ui/art";
import Link from "next/link";
export const price = (p: Product) => (p.pricePaise === null ? "Ask for the price" : inr(p.pricePaise));
/** Its own photo, or the startup's label. Never somebody else's picture. */
export function ProductPhoto({ p, large, eager }: { p: Product; large?: boolean; eager?: boolean }) {
  return p.photo ? <img className="photo" src={imageUrl(p.photo, !large)} alt={large ? p.name : ""} width={560} height={560} loading={eager ? "eager" : "lazy"} decoding="async" /> : <Label category={p.brand.category} index={p.brand.palette} className="photo" />;
}
export function ProductCard({ product: p, eager, own }: { product: Product; eager?: boolean; own?: boolean }) {
  return <article className={`card good2 ${p.available ? "" : "out"}`}><div className="pic"><ProductPhoto p={p} eager={eager} /></div>{!p.available && <span className="ad">Not available</span>}
    <h3><Link href={`/p/${p.id}`}>{p.name}</Link></h3>{!own && <p>{p.brand.name}</p>}{p.startsAt && <p>{new Date(p.startsAt).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}</p>}<p className="rate"><b>{price(p)}</b>{p.offer && p.brand.reward !== "none" && <strong>{gives(p.offer, p.brand.reward)}</strong>}</p>{p.offer && !p.offer.flatPaise && p.offer.memberBps > p.offer.publicBps && <p className="sr">{pct(p.offer.memberBps)} back with a campus email</p>}</article>;
}
