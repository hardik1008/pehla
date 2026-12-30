"use client";
import { inr, points } from "@cashvapas/shared";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useConfirm } from "@cashvapas/web-ui/confirm";
import { useUser } from "@cashvapas/web-ui/user";
import { api } from "@cashvapas/web-ui/api";
import { disablePush } from "@/lib/push";
export default function DeleteAccount() {
  const { user, setUser } = useUser(), guard = useConfirm(), [b, setB] = useState<{ availablePaise: number; pendingPaise: number; pointsPaise: number }>(), [done, setDone] = useState(false), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const load = () => api.leaving().then(setB, (e) => setError(e.message));
  useEffect(() => { if (user) load(); }, [user?.id]);
  if (done) return <section className="band"><div className="column"><h1>Your account is deleted</h1><p role="status">You’re signed out everywhere. Thank you for backing new startups.</p></div></section>;
  const money = b ? b.availablePaise + b.pendingPaise : 0, total = money + (b?.pointsPaise ?? 0), lost = [money > 0 && inr(money), !!b?.pointsPaise && points(b.pointsPaise)].filter(Boolean).join(" and ");
  return <section className="band"><div className="column prose"><h1>Delete your account</h1>
    <p>We remove your name, email, phone number, passkeys, saved startups, and the text of your reviews. Indian tax and accounting law makes us keep order and payment records, with nothing in them that says who you are.</p><p>This can’t be undone.</p>
    {user === null ? <><p>Sign in first, so we know it’s you.</p><Link className="btn" href="/login?next=/delete-account">Sign in</Link></> : b && <>
      {total > 0 && <p className="error">You’ll lose {lost}.{money > 0 && ` ${inr(b.availablePaise)} is ready to withdraw and ${inr(b.pendingPaise)} is waiting to unlock.`}{b.availablePaise >= 100_00 && <> <Link href="/wallet">Withdraw it first</Link></>}</p>}
      <p><button className="btn" disabled={busy} onClick={async () => { setBusy(true); setError(""); try { await disablePush().catch(() => {}); await guard(() => api.deleteAccount(total)); setUser(null); setDone(true); } catch (e) { setError((e as Error).message); await load(); } finally { setBusy(false); } }}>{busy ? "One moment…" : total > 0 ? `Delete my account and lose ${lost}` : "Delete my account"}</button></p></>}
    {error && <p role="alert" className="error">{error}</p>}</div></section>;
}
