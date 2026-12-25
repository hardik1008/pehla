import "@fontsource/bagel-fat-one/400.css";
import "@fontsource-variable/figtree";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { ConfirmProvider } from "@/components/confirm";
import { Header } from "@/components/header";
import { UserProvider } from "@/components/user";
export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL ?? "http://localhost:3000"),
  title: { default: "Pehla: cashback from campus startups", template: "%s | Pehla" },
  description: "Buy from startups built on campus and get real cash back to your UPI.",
};
export const viewport: Viewport = { themeColor: "#ffc21a", viewportFit: "cover" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en-IN"><body><a className="skip" href="#main">Skip to content</a><UserProvider><Header /><main id="main"><ConfirmProvider>{children}</ConfirmProvider></main></UserProvider>
    <footer className="band foot"><span className="wordmark">Pehla</span><p>The first customers for startups built on campus.</p><nav aria-label="Footer"><Link href="/">Discover</Link><Link href="/studio">For founders</Link><Link href="/wallet">Wallet</Link><Link href="/account">Your account</Link></nav></footer></body></html>;
}
