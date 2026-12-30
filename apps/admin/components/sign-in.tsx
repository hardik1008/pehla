"use client";
import type { CodeSent } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { CodeInput } from "@cashvapas/web-ui/form";
import { passkeySignIn, passkeysWork } from "@cashvapas/web-ui/passkey";
import { useUser } from "@cashvapas/web-ui/user";
import { useEffect, useState } from "react";
export function SignIn() {
  const { setUser } = useUser(), [keys, setKeys] = useState(false), [email, setEmail] = useState(""), [sent, setSent] = useState<CodeSent>(), [code, setCode] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => setKeys(passkeysWork()), []);
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setError(""); try { await f(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  return <main id="main" className="gate"><span className="wordmark">Cashvapas</span><h1>Team sign-in</h1>
    {error && <p role="alert" className="error">{error}</p>}
    {keys && !sent && <button className="btn big" disabled={busy} onClick={() => run(async () => setUser(await passkeySignIn()))}>Use your passkey</button>}
    <form onSubmit={(e) => { e.preventDefault(); run(async () => { if (!sent) setSent(await api.requestCode({ email })); else setUser((await api.verifyCode(sent.challengeId, code, false)).user); }); }}>
      {sent ? <><p>We sent a 6-digit code to {email}.</p><CodeInput value={code} onChange={setCode} dev={sent.devCode} /></> : <><label htmlFor="email">{keys ? "No passkey yet? Use your work email" : "Work email"}</label><input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></>}
      <button className={`btn big ${keys && !sent ? "ghost" : ""}`} disabled={busy}>{busy ? "One moment…" : sent ? "Sign in" : "Email me a code"}</button></form></main>;
}
