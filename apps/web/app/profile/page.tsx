"use client";
import type { Profile } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useRequireUser, useUser } from "@cashvapas/web-ui/user";
import Link from "next/link";
import { useEffect, useState } from "react";
import { disablePush } from "@/lib/push";
import { BUSINESS_URL } from "@/lib/links";
export default function ProfilePage() {
  const user = useRequireUser(), { setUser } = useUser(), [p, setP] = useState<Profile>(), [error, setError] = useState("");
  useEffect(() => { if (user) api.profile().then(setP, (e) => setError(e.message)); }, [user?.id]);
  if (!user || !p) return <section className="band"><h1>Profile</h1>{error ? <p role="alert" className="error">{error}</p> : <p aria-busy>Loading…</p>}</section>;
  const rows: [string, string, string][] = [
    ["/orders", "Your orders", p.waiting ? `${p.waiting} waiting for a seller` : `${p.orders} so far`], ["/backed", "Backed and saved", `${p.startups} backed, ${p.saved} saved`], ["/sharing", "Sharing rewards", "Your links, and what they earned"],
    ["/updates", "Updates", "News about your orders, and what to tell you"], ["/help#write", "Help", p.answered ? `${p.answered} ${p.answered === 1 ? "answer" : "answers"} from our team` : p.tickets ? `${p.tickets} with our team` : "Answers, or write to our team"], ["/account", "Account settings", "Phone, email, passkeys, devices and your data"]];
  return <section className="band"><div className="column"><h1>Profile</h1><p>{user.email ?? user.phone}<br /><span className="soft">{p.campus ? `${p.campus}, so you get the campus rates. ` : "No campus email yet. Add one in account settings to get the higher campus rates. "}Here since {new Date(p.since).toLocaleDateString("en-IN", { month: "long", year: "numeric" })}.</span></p>
    <ul className="menu">{rows.map(([href, name, about]) => <li key={href}><Link href={href}><b>{name}</b><span>{about}</span></Link></li>)}<li><a href={BUSINESS_URL}><b>Sell on Cashvapas</b><span>For founders</span></a></li></ul>
    <button className="btn ghost" onClick={async () => { await disablePush().catch(() => {}); await api.logout().catch(() => {}); setUser(null); }}>Sign out</button></div></section>;
}
