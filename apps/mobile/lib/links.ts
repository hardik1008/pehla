import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { WEB_URL } from "./api";
/** Opens one of our own addresses: here when the app has that page, otherwise on the website. */
export function open(href: string) {
  const at = href.split(/[?#]/)[0]!;
  if (at === "/account" || at === "/profile") return router.push("/you");
  if (at === "/help") return router.push("/support");
  if (at === "/" || /^\/(wallet|backed|updates|deals|sharing|products|orders|support|(orders|support|p|b|at|bill)\/[\w-]+)$/.test(at)) return router.push(href as any);
  return WebBrowser.openBrowserAsync(WEB_URL + href);
}
/** The code inside one of our printed QR codes. Anybody else's gives nothing, so a stranger's poster can't send people anywhere. */
export function stallCode(text: string) {
  const site = WEB_URL.replace(/\/+$/, ""), s = text.trim();
  return s.startsWith(`${site}/at/`) ? s.slice(site.length + 4).match(/^([A-Za-z0-9]{12})\/?$/)?.[1]?.toUpperCase() : undefined;
}
/** A stall's printed code, or a bill on the seller's screen. */
export function scanned(text: string) {
  const code = stallCode(text); if (code) return `/at/${code}`;
  const site = WEB_URL.replace(/\/+$/, ""), s = text.trim(), token = s.startsWith(`${site}/bill/`) ? s.slice(site.length + 6).match(/^([\w-]{20,64})\/?$/)?.[1] : undefined;
  return token && `/bill/${token}`;
}
/** One per attempt, so a retry can't do it twice. It isn't a secret. */
export const newKey = () => "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => { const r = Math.floor(Math.random() * 16); return (c === "x" ? r : (r & 3) | 8).toString(16); });
