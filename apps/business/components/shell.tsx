"use client";
import type { Connection, Studio } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { Offline } from "@cashvapas/web-ui/offline";
import { useRequireUser, useUser } from "@cashvapas/web-ui/user";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Icon, type IconName } from "./icon";
import { Invited, Staff } from "./staff";
import { Start } from "./start";
type Business = Studio & { brand: NonNullable<Studio["brand"]> };
type Ctx = { s: Business; link: Connection | null; reload: () => Promise<unknown> };
const C = createContext<Ctx>(null!);
/** This founder's business, loaded once and shared by every screen. */
export const useBusiness = () => useContext(C);
/** What the sales screens need, for owners and for people who work for them. */
type Sales = { manual: boolean; connected: boolean; owner: boolean; outOfFunds: boolean; reload: () => Promise<unknown> };
export const SalesContext = createContext<Sales>(null!);
export const useSales = () => useContext(SalesContext);
export const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
/** One honest word for where the business stands, and what would change it. */
export function standing({ s, link }: Pick<Ctx, "s" | "link">): { tag: string; tone: "good" | "wait" | "bad"; why?: string; href?: string; act?: string } {
  if (s.brand.status === "suspended") return { tag: "Hidden", tone: "bad", why: `${s.brand.statusReason ? `Our team said: ${s.brand.statusReason}${/[.!?]$/.test(s.brand.statusReason) ? "" : "."} ` : ""}Shoppers can’t see you, and cashback on recent orders waits until this is sorted out.`, href: "/help", act: "Get help" };
  const said = s.brand.statusReason?.trim().replace(/([^.!?])$/, "$1.") ?? "";
  if (s.brand.status === "rejected") return { tag: "Not listed", tone: "bad", why: `We decided not to list you. ${said} If you think that’s wrong, ask us to look again.`, href: "/help", act: "Ask us" };
  if (s.brand.status === "changes") return { tag: "Changes needed", tone: "bad", why: `Our team said: ${said} Change it under Your page, then send it again.`, href: "/page", act: "Make changes" };
  if (s.brand.listing !== "published") return { tag: s.brand.listing === "draft" ? "Hidden by you" : "Put away", tone: "wait", why: "You switched your page off, so shoppers can’t see you.", href: "/page", act: "Publish" };
  if (link?.status === "failing") return { tag: "Needs attention", tone: "bad", why: link.problem ?? "We can’t reach your store.", href: "/connect", act: "Fix it" };
  if (s.brand.status === "review") return { tag: "Being checked", tone: "wait", why: "Our team is checking your startup. You can finish the steps below while you wait." };
  if (link?.status !== "live") return { tag: "Not connected", tone: "wait", why: "Shoppers can’t see you until we know how you take orders.", href: "/connect", act: link ? "Finish connecting" : "Connect" };
  if (s.brand.fundsPaise <= 0) return { tag: "Out of funds", tone: "bad", why: "Your offers are hidden. Add money to show them again.", href: "/money", act: "Add money" };
  if (!s.offers.some((o) => o.status === "live")) return { tag: "No live offer", tone: "wait", why: s.offers.some((o) => o.status === "review") ? "Our team is checking your offer. It goes live after that." : "Shoppers find you through your offers.", ...(!s.offers.some((o) => o.status === "review") && { href: "/offers", act: "Go to offers" }) };
  if (!s.open) return { tag: "Hidden", tone: "bad", why: "Your live offers are hidden. There isn’t enough money or budget left to cover cashback on a ₹100 order, or the last day has passed.", href: s.brand.fundsPaise < 50_00 ? "/money" : "/offers", act: s.brand.fundsPaise < 50_00 ? "Add money" : "Go to offers" };
  return { tag: "Selling", tone: "good" };
}
const MAIN: [string, string, IconName][] = [["/", "Home", "home"], ["/orders", "Orders", "orders"], ["/offers", "Offers", "offers"], ["/money", "Money", "money"]];
export const REST: [string, string, IconName][] = [["/products", "Products", "goods"], ["/customers", "Customers", "people"], ["/places", "QR codes", "qr"], ["/page", "Your page", "page"], ["/connect", "How you take orders", "connect"], ["/team", "Team", "team"], ["/help", "Help", "help"]];
export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return path === "/login" ? <main id="main" className="open">{children}</main> : <Inside path={path}>{children}</Inside>;
}
export const signOut = async (setUser: (u: null) => void) => { await api.logout().catch(() => {}); setUser(null); };
function Inside({ path, children }: { path: string; children: React.ReactNode }) {
  const user = useRequireUser(), { setUser } = useUser(), [s, setS] = useState<Studio>(), [link, setLink] = useState<Connection | null>(null), [error, setError] = useState("");
  const load = useCallback(async () => {
    try { const [a, b] = await Promise.all([api.studio(), api.connection()]); setS(a); setLink(b.connection); setError(""); }
    catch (e: any) { if (e.status === 401) setUser(null); else setError(e.message); }
  }, [setUser]);
  useEffect(() => { setS(undefined); if (!user) return; load(); const t = setInterval(() => { if (!document.hidden) load(); }, 30_000); return () => clearInterval(t); }, [user?.id, load]);
  useEffect(() => { scrollTo(0, 0); }, [path]);
  if (!user || !s) return <main id="main" className="gate"><span className="wordmark">Cashvapas</span>{error ? <><p role="alert" className="error">{error}</p><button className="btn" onClick={load}>Try again</button></> : <p aria-busy>Loading your business…</p>}</main>;
  if (!s.brand && s.workplace) return <Staff work={s.workplace} path={path} reload={load} />;
  if (!s.brand && s.invites.length) return <Invited invites={s.invites} done={load} out={() => signOut(setUser)} />;
  if (!s.brand) return <Start who={user.email ?? user.phone ?? ""} done={load} out={() => signOut(setUser)} />;
  const sales = { manual: link?.method === "manual", connected: !!link, owner: true, outOfFunds: s.brand.status === "approved" && link?.status === "live" && s.brand.fundsPaise <= 0, reload: load };
  const now = { s: s as Business, link, reload: load }, at = standing(now), bad = !link || link.status !== "live";
  const item = ([href, name, icon]: [string, string, IconName]) => <Link key={href} href={href} aria-current={(href === "/" ? path === "/" : path.startsWith(href)) ? "page" : undefined}><Icon name={icon} /><span>{name}</span>
    {href === "/orders" && s.missing + s.waiting > 0 && <b className="count" aria-label={`${s.missing + s.waiting} to answer`}>{s.missing + s.waiting}</b>}{href === "/connect" && bad && <i className="dot" role="img" aria-label="needs attention" />}</Link>;
  return <C value={now}><SalesContext value={sales}><div className="shell">
    <nav className="side" aria-label="Main"><Link href="/" className="wordmark">Cashvapas<small>Business</small></Link>
      {(link?.method === "manual" || s.brand.contact.sells.includes("person")) && <Link href="/sale" className="btn"><Icon name="sale" size={20} />New sale</Link>}
      {MAIN.map(item)}<hr />{REST.map(item)}
      <div className="me"><span>{user.email ?? user.phone}</span><button className="link" onClick={() => signOut(setUser)}>Sign out</button></div></nav>
    <header className="bar"><Link href="/" className="wordmark" aria-label="Cashvapas Business, home">Cashvapas<small>Business</small></Link><span className={`tag ${at.tone}`}>{at.tag}</span></header>
    <main id="main"><Offline />{error && <p role="alert" className="error">{error}</p>}{children}</main>
    <nav className="dock" aria-label="Main, at the bottom">{MAIN.map(item)}<Link href="/more" aria-current={["/more", ...REST.map(([h]) => h)].some((h) => path.startsWith(h)) ? "page" : undefined}><Icon name="more" /><span>More</span>{bad && <i className="dot" role="img" aria-label="needs attention" />}</Link></nav>
  </div></SalesContext></C>;
}
