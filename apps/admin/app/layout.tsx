import "@fontsource-variable/anek-latin/standard.css";
import "@cashvapas/web-ui/base.css";
import "./admin.css";
import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { ConfirmProvider } from "@cashvapas/web-ui/confirm";
import { EnvironmentStrip } from "@cashvapas/web-ui/environment";
import { UserProvider } from "@cashvapas/web-ui/user";
import { AskProvider } from "@/components/ask";
import { Shell } from "@/components/shell";
export const metadata: Metadata = { title: { default: "Cashvapas admin", template: "%s | Cashvapas admin" }, robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#1c1312", viewportFit: "cover" };
export default async function Layout({ children }: { children: React.ReactNode }) {
  await connection(); // each view needs its own number, see proxy.ts
  return <html lang="en-IN"><body><a className="skip" href="#main">Skip to content</a><EnvironmentStrip /><UserProvider><ConfirmProvider><AskProvider><Shell>{children}</Shell></AskProvider></ConfirmProvider></UserProvider></body></html>;
}
