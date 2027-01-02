import { SELLS, type BrandPage } from "@cashvapas/shared";
import { HoursList } from "@cashvapas/web-ui/hours";
const shown = (p: string) => `${p.slice(0, 3)} ${p.slice(3, 8)} ${p.slice(8)}`;
const Open = ({ now }: { now: boolean | null }) => (now === null ? null : <span className={`tag ${now ? "good" : ""}`}>{now ? "Open now" : "Closed now"}</span>);
/** Where they are, when they're open and how to reach them. Only what the startup wrote itself, and it says so. */
export function Find({ c, places, name }: { c: BrandPage["contact"]; places: BrandPage["places"]; name: string }) {
  const ways: [string, string, string][] = [...(c.phone ? [["Call", shown(c.phone), `tel:${c.phone}`] as [string, string, string]] : []), ...(c.whatsapp ? [["WhatsApp", shown(c.whatsapp), `https://wa.me/${c.whatsapp.slice(1)}`] as [string, string, string]] : []), ...(c.instagram ? [["Instagram", `@${c.instagram}`, `https://instagram.com/${c.instagram}`] as [string, string, string]] : []), ...(c.contactEmail ? [["Email", c.contactEmail, `mailto:${c.contactEmail}`] as [string, string, string]] : [])];
  if (!ways.length && !places.length && !c.hours && !c.serviceArea) return null;
  return <section className="band find2" id="find" style={{ paddingTop: 0 }}><h2>Find them</h2><div className="cols">
    {(c.hours || c.serviceArea || c.sells.length > 0) && <div>{c.hours && <><h3>Hours <Open now={c.openNow} /></h3><HoursList hours={c.hours} /></>}{c.serviceArea && <p><b>Delivers or meets:</b> {c.serviceArea}</p>}{c.sells.length > 0 && <p><b>Sells:</b> {c.sells.map((x) => SELLS.find((y) => y.id === x)!.name.toLowerCase()).join(", ")}</p>}</div>}
    {places.map((p) => <div key={p.name}><h3>{p.name} <Open now={p.openNow} /></h3><p>{p.address}</p>{p.hours && <HoursList hours={p.hours} />}</div>)}
    {ways.length > 0 && <div><h3>Contact</h3><dl className="hours">{ways.map(([k, v, href]) => <div key={k}><dt>{k}</dt><dd><a href={href} rel="noopener nofollow">{v}</a></dd></div>)}</dl><p className="soft">{name} wrote these. Buying through a message alone doesn’t earn cashback: start from an offer here first.</p></div>}</div></section>;
}
