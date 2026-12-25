"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Matchbox } from "@/components/ui";
import { useUser } from "@/components/user";
import { api } from "@/lib/api";
/** Only same-site paths, so a crafted link can't send people elsewhere after sign-in. */
function nextPath() {
  const raw = new URLSearchParams(location.search).get("next") ?? "/";
  try { const u = new URL(raw, location.origin); return u.origin === location.origin ? u.pathname + u.search : "/"; } catch { return "/"; }
}
export default function Login() {
  const { setUser } = useUser(), router = useRouter();
  const [email, setEmail] = useState(""), [code, setCode] = useState(""), [sent, setSent] = useState(false), [dev, setDev] = useState<string>(), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      if (!sent) { const r = await api.requestCode(email); setDev(r.devCode); setSent(true); }
      else { setUser((await api.verifyCode(email, code)).user); router.replace(nextPath()); }
    } catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  }
  return <section className="band login"><form onSubmit={submit}>
    <h1>{sent ? "Check your email" : "Sign in"}</h1><p>{sent ? `We sent a 6-digit code to ${email}.` : "Use your campus email to get the higher campus rates."}</p>
    {!sent ? <><label htmlFor="email">Email</label><input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></>
      : <><label htmlFor="code">Code</label><input key="code" id="code" className="code" required autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
        {dev && <p className="note">Development only: your code is {dev}</p>}</>}
    {error && <p role="alert" className="error">{error}</p>}
    <button className="btn big" disabled={busy}>{busy ? "One moment…" : sent ? "Sign in" : "Email me a code"}</button>
    {sent && <button type="button" className="link" onClick={() => { setSent(false); setCode(""); setError(""); }}>Use a different email</button>}
  </form><Matchbox category="events" index={0} name="Pehla" /></section>;
}
