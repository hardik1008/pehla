"use client";
import { staffCan, STAFF_LEVELS, type AdminQueue, type StaffCan } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useConfirm } from "@cashvapas/web-ui/confirm";
import { passkeyAdd } from "@cashvapas/web-ui/passkey";
import { useUser } from "@cashvapas/web-ui/user";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { SignIn } from "./sign-in";
type Ctx = { can: (what: StaffCan) => boolean; d: AdminQueue; busy: boolean; error: string; run: (f: () => Promise<unknown>) => Promise<void> };
const C = createContext<Ctx>(null!);
/** What's waiting, and one way to act on it: runs, refreshes everything, and shows what went wrong. */
export const useDesk = () => useContext(C);
export const waiting = (d: AdminQueue) => d.brands.filter((b) => b.status === "review").length + d.offers.length + d.drops.length + d.missing.length + d.changes.length;
/** Withdrawals that need a person. The rest are on their way. */
export const byHand = (d: AdminQueue) => d.payouts.filter((p) => p.stage === "review" || p.stage === "stuck");
/** The menu, by the work it’s for. Each page names the permission its data needs, and people only see theirs. */
const MENU: [string, [string, string, StaffCan, ((d: AdminQueue) => number)?][]][] = [
  ["Startups", [["/queue", "To review", "startups", waiting], ["/stores", "Stores", "startups", (d) => d.brands.filter((b) => b.connection === "failing").length], ["/deals", "Deals", "deals", (d) => d.deals]]],
  ["Customers", [["/orders", "Orders", "support"], ["/people", "People", "support"], ["/risk", "Patterns", "support", (d) => d.risks], ["/support", "Messages", "support", (d) => d.tickets], ["/reviews", "Product reviews", "support"]]],
  ["Money", [["/payouts", "Withdrawals", "money", (d) => byHand(d).length], ["/approvals", "To approve", "money", (d) => d.approvals], ["/gifts", "Gift cards", "money", (d) => d.gifts.length], ["/bank", "Bank match", "money"]]],
  ["Platform", [["/growth", "Growth", "reports"], ["/campuses", "Campuses", "settings"], ["/team", "Team", "team"], ["/activity", "Activity", "activity"], ["/system", "System", "settings"]]],
];
export function Shell({ children }: { children: React.ReactNode }) {
  const { user, setUser } = useUser(), guard = useConfirm(), path = usePathname(), [d, setD] = useState<AdminQueue>(), [stop, setStop] = useState<{ code: string; message: string }>(), [error, setError] = useState(""), [told, setTold] = useState(""), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setD(await api.adminQueue()); setStop(undefined); } catch (e: any) { if (e.status === 401) setUser(null); else if (e.status === 403) setStop(e); else setError(e.message); } }, [setUser]);
  useEffect(() => { setD(undefined); setStop(undefined); if (!user) return; load(); const t = setInterval(() => { if (!document.hidden) load(); }, 20_000); return () => clearInterval(t); }, [user?.id, load]);
  useEffect(() => { setError(""); setTold(""); document.querySelector(".side [aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [path, !!d]);
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setError(""); setTold(""); try { const r = await guard(f) as { waiting?: boolean } | undefined; await load(); if (r?.waiting) setTold("This is a large payment, so it’s waiting for a second person. They’ll find it under To approve."); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const out = async () => { await api.logout().catch(() => {}); setUser(null); };
  if (user === null) return <SignIn />;
  if (stop) return <main id="main" className="gate"><span className="wordmark">Cashvapas</span><h1>{stop.code === "passkey_required" ? "One more step" : "This app is for the team"}</h1><p>{stop.message}</p>{error && <p role="alert" className="error">{error}</p>}
    {stop.code === "passkey_required" && <button className="btn big" disabled={busy} onClick={() => run(passkeyAdd)}>Add a passkey</button>}<button className="link" onClick={out}>Sign out</button></main>;
  if (!user || !d) return <main id="main" className="gate">{error ? <><p role="alert" className="error">{error}</p><button className="btn" onClick={() => { setError(""); load(); }}>Try again</button></> : <p aria-busy>Loading…</p>}</main>;
  const can = (what: StaffCan) => staffCan(user.staff, what), page = MENU.flatMap(([, l]) => l).find(([h]) => path.startsWith(h)), allowed = (!page || can(page[2])) && (path !== "/stores/new" || can("settings"));
  const item = (href: string, name: string, n = 0) => <Link key={href} href={href} aria-current={(href === "/" ? path === "/" : path.startsWith(href)) ? "page" : undefined}>{name}{n > 0 && <b className="count" aria-label={`${n} waiting`}>{n}</b>}</Link>;
  return <C value={{ can, d, busy, error, run }}><div className="shell"><nav className="side" aria-label="Admin"><Link href="/" className="wordmark">Cashvapas</Link>
      {item("/", "Overview", d.alerts.length)}{MENU.map(([group, list]) => { const mine = list.filter((l) => can(l[2])); return mine.length > 0 && <div key={group} className="group" role="group" aria-label={group}><small aria-hidden>{group}</small>{mine.map(([h, name, , n]) => item(h, name, n?.(d)))}</div>; })}
      <div className="me"><span>{user.email}</span><span>{user.staff && STAFF_LEVELS[user.staff].name}</span><button className="link" onClick={out}>Sign out</button></div></nav>
    <main id="main">{error && <p role="alert" className="error" style={{ marginBottom: 16 }}>{error}</p>}{told && <p role="status" className="note" style={{ marginBottom: 16 }}>{told}</p>}{allowed ? children : <><h1>Not part of your role</h1><p>You’re signed in as {user.staff && STAFF_LEVELS[user.staff].name.toLowerCase()}. A super admin can change that under Team.</p></>}</main></div></C>;
}
