// Shows push notifications while Cashvapas is closed. It caches nothing, so it can never serve a stale page.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  let m = {};
  try { m = e.data.json(); } catch { /* still show something: browsers require it */ }
  e.waitUntil(self.registration.showNotification(m.title || "Cashvapas", { body: m.body || "You have an update.", tag: m.tag, icon: "/icon-192.png", badge: "/badge.png", data: { href: m.href } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.href || "/updates", self.location.origin);
  if (url.origin !== self.location.origin) return;
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: "window" }))[0];
    if (open) { await open.focus(); if ("navigate" in open) return open.navigate(url.href).catch(() => self.clients.openWindow(url.href)); }
    return self.clients.openWindow(url.href);
  })());
});
