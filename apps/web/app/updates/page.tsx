"use client";
import type { Notifications } from "@cashvapas/shared";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PushCard } from "@/components/push";
import { useRequireUser } from "@cashvapas/web-ui/user";
import { api } from "@cashvapas/web-ui/api";
export default function Updates() {
  const user = useRequireUser(), [n, setN] = useState<Notifications>(), [error, setError] = useState("");
  useEffect(() => {
    if (!user) return;
    const load = () => document.hidden ? undefined : api.notifications().then((r) => {
      // Keep the "new" dots while the page stays open, even though they're now marked as read.
      setN((old) => ({ ...r, items: r.items.map((i) => ({ ...i, unread: i.unread || !!old?.items.some((o) => o.id === i.id && o.unread) })) })); setError("");
      if (r.unread) api.readNotifications().catch(() => {});
    }, (e) => setError(e.message));
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [user]);
  return <section className="band updatespage"><div><h1>Updates</h1>{error && <p role="alert" className="error">{error}</p>}
    {!n ? !error && <p aria-busy>Loading…</p> : n.items.length ? <ul className="rows updates">{n.items.map((i) => <li key={i.id} className={i.unread ? "new" : ""}><Link href={i.href}><b>{i.title}</b><span>{i.body}</span></Link><time dateTime={i.createdAt}>{new Date(i.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</time></li>)}</ul>
      : <div className="empty"><p>We’ll tell you here when cashback is tracked, unlocked or paid.</p><Link href="/" className="btn">Find something to buy</Link></div>}</div><PushCard /></section>;
}
