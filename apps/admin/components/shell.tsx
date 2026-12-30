"use client";
import type { AdminQueue } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useConfirm } from "@cashvapas/web-ui/confirm";
import { passkeyAdd } from "@cashvapas/web-ui/passkey";
import { useUser } from "@cashvapas/web-ui/user";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { SignIn } from "./sign-in";
type Ctx = { d: AdminQueue; busy: boolean; error: string; run: (f: () => Promise<unknown>) => Promise<void> };
const C = createContext<Ctx>(null!);
/** What's waiting, and one way to act on it: runs, refreshes everything, and shows what went wrong. */
export const useDesk = () => useContext(C);
export const waiting = (d: AdminQueue) => d.brands.filter((b) => b.status === "review").length + d.offers.length + d.drops.length + d.missing.length;
/** Withdrawals that need a person. The rest are on their way. */
export const byHand = (d: AdminQueue) => d.payouts.filter((p) => p.stage === "review" || p.stage === "stuck");
export function Shell({ children }: { children: React.ReactNode }) {
  const { user, setUser } = useUser(), guard = useConfirm(), path = usePathname(), [d, setD] = useState<AdminQueue>(), [stop, setStop] = useState<{ code: string; message: string }>(), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setD(await api.adminQueue()); setStop(undefined); } catch (e: any) { if (e.status === 401) setUser(null); else if (e.status === 403) setStop(e); else setError(e.message); } }, [setUser]);
  useEffect(() => { setD(undefined); setStop(undefined); if (!user) return; load(); const t = setInterval(() => { if (!document.hidden) load(); }, 20_000); return () => clearInterval(t); }, [user?.id, load]);
  useEffect(() => { setError(""); document.querySelector(".side [aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [path, !!d]);
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setError(""); try { await guard(f); await load(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const out = async () => { await api.logout().catch(() => {}); setUser(null); };
  if (user === null) return <SignIn />;
  if (stop) return <main id="main" className="gate"><span className="wordmark">Cashvapas</span><h1>{stop.code === "passkey_required" ? "One more step" : "This app is for the team"}</h1><p>{stop.message}</p>{error && <p role="alert" className="error">{error}</p>}
    {stop.code === "passkey_required" && <button className="btn big" disabled={busy} onClick={() => run(passkeyAdd)}>Add a passkey</button>}<button className="link" onClick={out}>Sign out</button></main>;
  if (!user || !d) return <main id="main" className="gate">{error ? <><p role="alert" className="error">{error}</p><button className="btn" onClick={() => { setError(""); load(); }}>Try again</button></> : <p aria-busy>Loading…</p>}</main>;
  const item = (href: string, name: string, n = 0) => <Link href={href} aria-current={(href === "/" ? path === "/" : path.startsWith(href)) ? "page" : undefined}>{name}{n > 0 && <b className="count" aria-label={`${n} waiting`}>{n}</b>}</Link>;
  return <C value={{ d, busy, error, run }}><div className="shell"><nav className="side" aria-label="Admin"><Link href="/" className="wordmark">Cashvapas</Link>
      {item("/", "Overview", d.alerts.length)}{item("/queue", "To review", waiting(d))}{item("/payouts", "Withdrawals", byHand(d).length)}{item("/gifts", "Gift cards", d.gifts.length)}{item("/stores", "Stores", d.brands.filter((b) => b.connection === "failing").length)}{item("/deals", "Deals", d.deals)}{item("/growth", "Growth")}{item("/campuses", "Campuses")}{item("/people", "People")}{item("/reviews", "Product reviews")}{item("/activity", "Activity")}
      <div className="me"><span>{user.email}</span><button className="link" onClick={out}>Sign out</button></div></nav>
    <main id="main">{error && <p role="alert" className="error" style={{ marginBottom: 16 }}>{error}</p>}{children}</main></div></C>;
}
