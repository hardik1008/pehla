import { back, labelSvg, palette, pct, type Category, type Offer } from "@cashvapas/shared";
import Link from "next/link";
import { Save } from "./save";
type BrandCard = Offer["brand"];
export const imageUrl = (id: string, small = false) => `/api/v1/images/${id}${small ? "?w=480" : ""}`;
export function Label({ category, index, className = "" }: { category: Category; index: number; className?: string }) {
  // Safe as HTML: the artwork is generated from fixed tables, never from user text.
  return <div aria-hidden className={`label ${className}`} dangerouslySetInnerHTML={{ __html: labelSvg(category, index) }} />;
}
/** The startup's own photo, or its label artwork until it adds one. */
export function Photo({ brand: b, alt = "", large, eager }: { brand: BrandCard; alt?: string; large?: boolean; eager?: boolean }) {
  if (!b.photo) return <Label category={b.category} index={b.palette} className="photo" />;
  // eslint-disable-next-line @next/next/no-img-element -- already resized and cached forever by our own API
  return <img className="photo" src={imageUrl(b.photo, !large)} srcSet={large ? undefined : `${imageUrl(b.photo, true)} 560w, ${imageUrl(b.photo)} 1400w`} sizes={large ? undefined : "(max-width:560px) 50vw, 300px"} alt={alt} width={560} height={560} loading={eager ? "eager" : "lazy"} decoding="async" />;
}
/** The keepsake a first customer gets. */
export function Matchbox({ brand: b, number }: { brand: Pick<BrandCard, "category" | "palette" | "name">; number?: number }) {
  const p = palette(b.palette);
  return <div className="matchbox" role="img" aria-label={number ? `${b.name}, customer number ${number}` : b.name} style={{ "--paper": p.paper, "--deep": p.ink } as React.CSSProperties}><Label category={b.category} index={b.palette} /><b>{b.name}{number && <em>No. {number}</em>}</b><i /></div>;
}
const STAR = "M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z";
export const Star = ({ size = 16 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d={STAR} /></svg>;
export const Rating = ({ brand: b, count }: { brand: BrandCard; count?: boolean }) => b.rating ? <span className="stars"><Star /><span className="sr">Rated </span>{b.rating}{count && <span className="soft"> from {b.ratings} buyers</span>}</span> : null;
export function OfferCard({ offer: o, eager, sponsored }: { offer: Offer; eager?: boolean; sponsored?: boolean }) {
  return <article className="card"><div className="pic"><Photo brand={o.brand} eager={eager} /></div>{sponsored && <span className="ad">Sponsored</span>}<Save slug={o.brand.slug} name={o.brand.name} />
    <h3><Link href={`/b/${o.brand.slug}`}>{o.brand.name}</Link><Rating brand={o.brand} /></h3><p>{o.brand.tagline}</p>
    <p className="rate"><strong className={o.brand.reward === "none" ? "soft" : undefined}>{back(o.publicBps, o.brand.reward)}</strong>{o.memberBps > o.publicBps && <span>{pct(o.memberBps)} on campus</span>}</p></article>;
}
type Step = { what: string; when: string; state?: "done" | "off" };
export const Trail = ({ steps }: { steps: Step[] }) => <ol className="trail">{steps.map((s) => <li key={s.what} className={s.state}><span>{s.what}</span><time>{s.when}</time></li>)}</ol>;
