import { labelSvg, palette, pct, type Category, type Offer } from "@pehla/shared";
import Link from "next/link";
export function Label({ category, index, className = "" }: { category: Category; index: number; className?: string }) {
  // Safe as HTML: the artwork is generated from fixed tables, never from user text.
  return <div aria-hidden className={`label ${className}`} dangerouslySetInnerHTML={{ __html: labelSvg(category, index) }} />;
}
export function Matchbox({ category, index, name, className = "" }: { category: Category; index: number; name: string; className?: string }) {
  const p = palette(index);
  return <div aria-hidden className={`matchbox ${className}`} style={{ "--paper": p.paper, "--deep": p.ink, "--ground": p.ground } as React.CSSProperties}>
    <Label category={category} index={index} /><b>{name}</b><i />
  </div>;
}
export function OfferCard({ offer: o }: { offer: Offer }) {
  return <Link href={`/b/${o.brand.slug}`} className="card">
    <Label category={o.brand.category} index={o.brand.palette} />
    <h3>{o.brand.name}</h3>
    <p>{o.brand.tagline}</p>
    <p className="rate"><strong>{pct(o.publicBps)} back</strong>{o.memberBps > o.publicBps && <span>{pct(o.memberBps)} on campus</span>}</p>
  </Link>;
}
export function CodeInput({ value, onChange, dev }: { value: string; onChange: (v: string) => void; dev?: string }) {
  return <><label htmlFor="code">Code</label><input id="code" className="code" required autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} />{dev && <p className="note">Development only: your code is {dev}</p>}</>;
}
export function Switch({ name, about, on, onChange }: { name: string; about: string; on: boolean; onChange: () => void }) {
  return <label className="switch"><span><b>{name}</b><small>{about}</small></span><input type="checkbox" role="switch" checked={on} onChange={onChange} /></label>;
}
