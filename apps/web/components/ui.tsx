import { gives, pct, type Offer } from "@cashvapas/shared";
import Link from "next/link";
import { imageUrl, Label, Star } from "@cashvapas/web-ui/art";
import { Save } from "./save";
export { imageUrl, Label, Matchbox, Star } from "@cashvapas/web-ui/art";
type BrandCard = Offer["brand"];
/** The startup's own photo, or its label artwork until it adds one. */
export function Photo({ brand: b, alt = "", large, eager }: { brand: BrandCard; alt?: string; large?: boolean; eager?: boolean }) {
  if (!b.photo) return <Label category={b.category} index={b.palette} className="photo" />;
  // eslint-disable-next-line @next/next/no-img-element -- already resized and cached forever by our own API
  return <img className="photo" src={imageUrl(b.photo, !large)} srcSet={large ? undefined : `${imageUrl(b.photo, true)} 560w, ${imageUrl(b.photo)} 1400w`} sizes={large ? undefined : "(max-width:560px) 50vw, 300px"} alt={alt} width={560} height={560} loading={eager ? "eager" : "lazy"} decoding="async" />;
}
export const Rating = ({ brand: b, count }: { brand: BrandCard; count?: boolean }) => b.rating ? <span className="stars"><Star /><span className="sr">Rated </span>{b.rating}{count && <span className="soft"> from {b.ratings} buyers</span>}</span> : null;
export function OfferCard({ offer: o, eager, sponsored }: { offer: Offer; eager?: boolean; sponsored?: boolean }) {
  return <article className="card"><div className="pic"><Photo brand={o.brand} eager={eager} /></div>{sponsored && <span className="ad">Sponsored</span>}<Save slug={o.brand.slug} name={o.brand.name} />
    <h3><Link href={`/b/${o.brand.slug}`}>{o.brand.name}</Link><Rating brand={o.brand} /></h3><p>{o.brand.tagline}</p>
    <p className="rate"><strong className={o.brand.reward === "none" ? "soft" : undefined}>{gives(o, o.brand.reward)}</strong>{!o.flatPaise && o.memberBps > o.publicBps && <span>{pct(o.memberBps)} on campus</span>}</p></article>;
}
type Step = { what: string; when: string; state?: "done" | "off" };
export const Trail = ({ steps }: { steps: Step[] }) => <ol className="trail">{steps.map((s) => <li key={s.what} className={s.state}><span>{s.what}</span><time>{s.when}</time></li>)}</ol>;
