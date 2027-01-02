"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@cashvapas/web-ui/api";
import { useUser } from "@cashvapas/web-ui/user";
import { BUSINESS_URL } from "@/lib/links";
import { Icon } from "./icon";
const PLACES = [["/", "Home", "home"], ["/explore", "Explore", "explore"], ["/orders", "Orders", "orders"], ["/wallet", "Wallet", "wallet"], ["/profile", "Profile", "profile"]] as const;
/** The five main places: along the top on a computer, and under the thumb on a phone. */
export function Header() {
  const { user } = useUser(), path = usePathname(), [unread, setUnread] = useState(0);
  useEffect(() => { if (!user || path === "/updates") return setUnread(0); api.notifications().then((n) => setUnread(n.unread), () => {}); }, [user, path]);
  const here = (href: string) => (path === href || (href === "/orders" && path.startsWith("/orders/")) || (href === "/explore" && path.startsWith("/p/")) || (href === "/profile" && /^\/(account|sharing|support|delete-account)/.test(path)) ? "page" as const : undefined);
  return <><header className="top"><Link href="/" className="wordmark" aria-label="Cashvapas, home">Cashvapas</Link>
    <nav className="places" aria-label="Main">{PLACES.map(([href, name]) => <Link key={href} href={href} aria-current={here(href)}>{name}</Link>)}</nav>
    <div className="tools">{user?.role === "admin" && <a className="wide" href={process.env.NEXT_PUBLIC_ADMIN_URL ?? "http://localhost:3001"}>Admin</a>}<a className={user ? "wide" : "roomy"} href={BUSINESS_URL}>For founders</a>
      {user && <><Link className="round" href="/backed" aria-label="Backed and saved" aria-current={here("/backed")}><Icon name="saved" /></Link>
        <Link className="round" href="/updates" aria-label={unread ? `Updates, ${unread} new` : "Updates"} aria-current={here("/updates")}><Icon name="updates" />{unread > 0 && <b className="count" aria-hidden>{unread > 9 ? "9+" : unread}</b>}</Link></>}
      {!user && <Link href="/login" className="btn small" style={{ visibility: user === undefined ? "hidden" : "visible" }}>Sign in</Link>}</div></header>
    <nav className="dock" aria-label="Main">{PLACES.map(([href, name, icon]) => <Link key={href} href={href} aria-current={here(href)}><Icon name={icon} />{name}</Link>)}</nav></>;
}
