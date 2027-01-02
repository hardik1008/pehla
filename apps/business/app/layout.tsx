import "@fontsource-variable/anek-latin/standard.css";
import "@cashvapas/web-ui/base.css";
import "./business.css";
import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { ConfirmProvider } from "@cashvapas/web-ui/confirm";
import { EnvironmentStrip } from "@cashvapas/web-ui/environment";
import { UserProvider } from "@cashvapas/web-ui/user";
import { Shell } from "@/components/shell";
export const metadata: Metadata = { title: { default: "Cashvapas Business", template: "%s | Cashvapas Business" }, description: "Run your startup on Cashvapas: orders, offers and money.", robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f6f4f3" }, { media: "(prefers-color-scheme: dark)", color: "#211c1a" }], viewportFit: "cover" };
export default async function Layout({ children }: { children: React.ReactNode }) {
  await connection(); // each view needs its own number, see proxy.ts
  return <html lang="en-IN"><body><a className="skip" href="#main">Skip to content</a><EnvironmentStrip /><UserProvider><ConfirmProvider><Shell>{children}</Shell></ConfirmProvider></UserProvider></body></html>;
}
