import { labelSvg, palette, type Category, type Offer } from "@cashvapas/shared";
export const imageUrl = (id: string, small = false) => `/api/v1/images/${id}${small ? "?w=480" : ""}`;
export function Label({ category, index, className = "" }: { category: Category; index: number; className?: string }) {
  // Safe as HTML: the artwork is generated from fixed tables, never from user text.
  return <div aria-hidden className={`label ${className}`} dangerouslySetInnerHTML={{ __html: labelSvg(category, index) }} />;
}
/** The keepsake a first customer gets. */
export function Matchbox({ brand: b, number }: { brand: Pick<Offer["brand"], "category" | "palette" | "name">; number?: number }) {
  const p = palette(b.palette);
  return <div className="matchbox" role="img" aria-label={number ? `${b.name}, customer number ${number}` : b.name} style={{ "--paper": p.paper, "--deep": p.ink } as React.CSSProperties}><Label category={b.category} index={b.palette} /><b>{b.name}{number && <em>No. {number}</em>}</b><i /></div>;
}
const STAR = "M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z";
export const Star = ({ size = 16 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d={STAR} /></svg>;
