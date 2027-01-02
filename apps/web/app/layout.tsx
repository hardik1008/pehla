import "@fontsource-variable/anek-latin/standard.css";
import "@cashvapas/web-ui/base.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { ConfirmProvider } from "@cashvapas/web-ui/confirm";
import { Header } from "@/components/header";
import { SavedProvider } from "@/components/saved";
import { BUSINESS_URL } from "@/lib/links";
import { EnvironmentStrip } from "@cashvapas/web-ui/environment";
import { Offline } from "@cashvapas/web-ui/offline";
import { UserProvider } from "@cashvapas/web-ui/user";
export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL ?? "http://localhost:3000"),
  title: { default: "Cashvapas: cashback from new Indian startups", template: "%s | Cashvapas" },
  description: "Buy from startups built on campus, get real cash back to your UPI, and see where every rupee is.",
  openGraph: { images: [{ url: "/share.png", width: 1200, height: 630, alt: "Cashvapas. Be their first customer." }] },
};
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#ffffff" }, { media: "(prefers-color-scheme: dark)", color: "#151110" }], viewportFit: "cover" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en-IN"><body><a className="skip" href="#main">Skip to content</a><EnvironmentStrip /><Offline /><UserProvider><SavedProvider><Header /><main id="main"><ConfirmProvider>{children}</ConfirmProvider></main></SavedProvider></UserProvider>
    <footer className="band foot"><div><span className="wordmark">Cashvapas</span><p>The first customers for startups built on campus.</p></div>
      <nav aria-label="Footer"><a href={BUSINESS_URL}>For founders</a><Link href="/deals">Deals</Link><Link href="/help">Help</Link><Link href="/account">Your account</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/delete-account">Delete your account</Link></nav></footer></body></html>;
}
