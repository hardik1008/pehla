import type { Offer } from "@cashvapas/shared";
import { Label, Matchbox } from "@cashvapas/web-ui/art";
/** Three real startups, each with its real next customer number. Until there are three, plain artwork with no names or numbers. */
export function Pile({ brands = [] }: { brands?: Offer["brand"][] }) {
  return brands.length >= 3 ? <div className="pile">{brands.slice(0, 3).map((b) => <Matchbox key={b.slug} brand={b} number={b.customers + 1} />)}</div>
    : <div className="pile" aria-hidden>{([["tech", 1], ["food", 4], ["fashion", 3]] as const).map(([c, i]) => <div key={c} className="matchbox" style={{ "--deep": "#3b0d14" } as React.CSSProperties}><Label category={c} index={i} /><i /></div>)}</div>;
}
