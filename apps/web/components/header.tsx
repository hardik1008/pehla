"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useUser } from "./user";
export function Header() {
  const { user } = useUser(), path = usePathname(), [unread, setUnread] = useState(0);
  useEffect(() => { if (!user) return setUnread(0); if (path === "/updates") return setUnread(0); api.notifications().then((n) => setUnread(n.unread), () => {}); }, [user, path]);
  const item = (href: string, text: string) => <Link href={href} aria-current={path === href ? "page" : undefined}>{text}</Link>;
  return <header className="top"><Link href="/" className="wordmark">Pehla</Link>
    <nav aria-label="Main">{item("/studio", "For founders")}{user?.role === "admin" && item("/admin", "Admin")}
      {user && <Link href="/updates" aria-current={path === "/updates" ? "page" : undefined}>Updates{unread > 0 && <b className="count" aria-label={`${unread} new`}>{unread > 9 ? "9+" : unread}</b>}</Link>}
      {user ? item("/wallet", "Wallet") : <Link href="/login" className="btn small" style={{ visibility: user === undefined ? "hidden" : "visible" }}>Sign in</Link>}</nav>
  </header>;
}
