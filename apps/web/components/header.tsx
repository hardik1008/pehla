"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useUser } from "./user";
export function Header() {
  const { user } = useUser(), path = usePathname();
  const item = (href: string, text: string) => <Link href={href} aria-current={path === href ? "page" : undefined}>{text}</Link>;
  return <header className="top"><Link href="/" className="wordmark">Pehla</Link>
    <nav aria-label="Main">{item("/studio", "For founders")}{user?.role === "admin" && item("/admin", "Admin")}
      {user ? item("/wallet", "Wallet") : <Link href="/login" className="btn small" style={{ visibility: user === undefined ? "hidden" : "visible" }}>Sign in</Link>}</nav>
  </header>;
}
