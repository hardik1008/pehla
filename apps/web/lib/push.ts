import { api } from "@cashvapas/web-ui/api";
export type PushState = "loading" | "off" | "on" | "blocked" | "needs_install" | "unsupported";
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
async function save(sub: PushSubscription) {
  const j = sub.toJSON();
  await api.addDevice({ kind: "web", token: j.endpoint!, keys: { p256dh: j.keys!.p256dh!, auth: j.keys!.auth! } });
}
export async function pushState(): Promise<PushState> {
  if (!supported()) {
    // iPhones only allow this for sites added to the Home Screen.
    const ios = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    return ios && !matchMedia("(display-mode: standalone)").matches ? "needs_install" : "unsupported";
  }
  if (Notification.permission === "denied") return "blocked";
  const sub = await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription();
  if (!sub || Notification.permission !== "granted") return "off";
  await save(sub); // Keeps this browser marked as active, and moves it to whoever is signed in.
  return "on";
}
/** Must be called from a tap. */
export async function enablePush(publicKey: string): Promise<PushState> {
  if ((await Notification.requestPermission()) !== "granted") return Notification.permission === "denied" ? "blocked" : "off";
  await navigator.serviceWorker.register("/sw.js");
  const reg = await navigator.serviceWorker.ready, key = bytes(publicKey);
  let sub = await reg.pushManager.getSubscription();
  const old = sub?.options?.applicationServerKey;
  if (sub && old && String(new Uint8Array(old)) !== String(key)) { await sub.unsubscribe(); sub = null; } // made with an earlier key
  await save(sub ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })));
  return "on";
}
export async function disablePush() {
  if (!supported()) return;
  const sub = await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription();
  if (sub) { await api.removeDevice(sub.endpoint).catch(() => {}); await sub.unsubscribe(); }
}
