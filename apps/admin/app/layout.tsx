import "@fontsource-variable/anek-latin/standard.css";
import "@pehla/web-ui/base.css";
import "./admin.css";
import type { Metadata, Viewport } from "next";
import { ConfirmProvider } from "@pehla/web-ui/confirm";
import { UserProvider } from "@pehla/web-ui/user";
import { AskProvider } from "@/components/ask";
import { Shell } from "@/components/shell";
export const metadata: Metadata = { title: { default: "Pehla admin", template: "%s | Pehla admin" }, robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#1c1312", viewportFit: "cover" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en-IN"><body><a className="skip" href="#main">Skip to content</a><UserProvider><ConfirmProvider><AskProvider><Shell>{children}</Shell></AskProvider></ConfirmProvider></UserProvider></body></html>;
}
