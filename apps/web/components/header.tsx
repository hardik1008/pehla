"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@cashvapas/web-ui/api";
import { useUser } from "@cashvapas/web-ui/user";
export function Header() {
  const { user } = useUser(), path = usePathname(), [unread, setUnread] = useState(0);
  useEffect(() => { if (!user || path === "/updates") return setUnread(0); api.notifications().then((n) => setUnread(n.unread), () => {}); }, [user, path]);
  const item = (href: string, text: string, cls = "") => <Link href={href} className={cls} aria-current={path === href ? "page" : undefined}>{text}</Link>;
  return <header className="top"><Link href="/" className="wordmark" aria-label="Cashvapas, home">Cashvapas</Link>
    <nav aria-label="Main">{item("/", "Discover", "wide")}{user && <>{item("/backed", "Backed")}{item("/wallet", "Wallet")}
        <Link href="/updates" aria-current={path === "/updates" ? "page" : undefined}>Updates{unread > 0 && <b className="count" aria-label={`${unread} new`}>{unread > 9 ? "9+" : unread}</b>}</Link></>}
      {user?.role === "admin" && <a className="wide" href={process.env.NEXT_PUBLIC_ADMIN_URL ?? "http://localhost:3001"}>Admin</a>}<span className="push" />{item("/studio", "For founders", user ? "wide" : "")}
      {!user && <Link href="/login" className="btn small" style={{ visibility: user === undefined ? "hidden" : "visible" }}>Sign in</Link>}</nav></header>;
}
