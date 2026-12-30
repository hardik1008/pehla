import "@fontsource-variable/anek-latin/standard.css";
import "@cashvapas/web-ui/base.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { ConfirmProvider } from "@cashvapas/web-ui/confirm";
import { Header } from "@/components/header";
import { SavedProvider } from "@/components/saved";
import { UserProvider } from "@cashvapas/web-ui/user";
export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL ?? "http://localhost:3000"),
  title: { default: "Cashvapas: cashback from new Indian startups", template: "%s | Cashvapas" },
  description: "Buy from startups built on campus, get real cash back to your UPI, and see where every rupee is.",
  openGraph: { images: ["/hero-1440.webp"] },
};
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#ffffff" }, { media: "(prefers-color-scheme: dark)", color: "#151110" }], viewportFit: "cover" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en-IN"><body><a className="skip" href="#main">Skip to content</a><UserProvider><SavedProvider><Header /><main id="main"><ConfirmProvider>{children}</ConfirmProvider></main></SavedProvider></UserProvider>
    <footer className="band foot"><div><span className="wordmark">Cashvapas</span><p>The first customers for startups built on campus.</p></div>
      <nav aria-label="Footer"><Link href="/studio">For founders</Link><Link href="/deals">Deals</Link><Link href="/help">Help</Link><Link href="/account">Your account</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/delete-account">Delete your account</Link></nav></footer></body></html>;
}
