"use client";
import type { CodeSent, User } from "@cashvapas/shared";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CodeInput } from "@cashvapas/web-ui/form";
import { useUser } from "@cashvapas/web-ui/user";
import { api } from "@cashvapas/web-ui/api";
import { passkeySignIn, passkeysWork } from "@cashvapas/web-ui/passkey";
/** Only same-site paths, so a crafted link can't send people elsewhere after sign-in. */
function nextPath() {
  const raw = new URLSearchParams(location.search).get("next") ?? "/";
  try { const u = new URL(raw, location.origin); return u.origin === location.origin ? u.pathname + u.search : "/"; } catch { return "/"; }
}
export default function Login() {
  const { user, setUser, phoneLogin } = useUser(), router = useRouter();
  const [by, setBy] = useState<"phone" | "email">("phone"), [who, setWho] = useState({ phone: "", email: "" }), [agree, setAgree] = useState(false), [code, setCode] = useState(""), [sent, setSent] = useState<CodeSent>(), [keys, setKeys] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => setKeys(passkeysWork()), []);
  const way = phoneLogin ? by : "email", phone = way === "phone";
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setError(""); try { await f(); } catch (x) { setError((x as Error).message); } finally { setBusy(false); } };
  const enter = (u: User) => setUser(u);
  useEffect(() => { if (user) router.replace(nextPath()); }, [user, router]);
  const submit = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    if (!sent) { setCode(""); setSent(await api.requestCode(phone ? { phone: who.phone } : { email: who.email })); }
    else enter((await api.verifyCode(sent.challengeId, code, phone && agree)).user);
  }); };
  return <section className="band login"><form onSubmit={submit}>
    <h1>{!sent ? "Sign in" : phone ? "Check WhatsApp" : "Check your email"}</h1>
    <p>{sent ? `We sent a 6-digit code to ${who[way]}. It works for ten minutes.` : phone ? "New here? This creates your account too." : "Use your campus email to get the higher campus rates."}</p>
    {sent ? <CodeInput value={code} onChange={setCode} dev={sent.devCode} /> : <>
      {phoneLogin && <div className="tabs" role="group" aria-label="How to sign in">{(["phone", "email"] as const).map((w) => <button key={w} type="button" aria-pressed={by === w} onClick={() => { setBy(w); setError(""); }}>{w === "phone" ? "WhatsApp" : "Email"}</button>)}</div>}
      {phone ? <><label htmlFor="phone">Mobile number</label><div className="phone"><span>+91</span><input id="phone" type="tel" required autoComplete="tel-national" inputMode="tel" maxLength={16} value={who.phone} onChange={(e) => setWho({ ...who, phone: e.target.value })} /></div>
        <label className="agree"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>Send me cashback, withdrawal and drop updates from Cashvapas on WhatsApp. I can stop any time.</span></label></>
        : <><label htmlFor="email">Email</label><input id="email" type="email" required autoComplete="email" value={who.email} onChange={(e) => setWho({ ...who, email: e.target.value })} /></>}</>}
    {error && <p role="alert" className="error">{error}</p>}
    <button className="btn big" disabled={busy}>{busy ? "One moment…" : sent ? "Sign in" : phone ? "Send code on WhatsApp" : "Email me a code"}</button>
    {sent ? <button type="button" className="link" onClick={() => { setSent(undefined); setError(""); }}>Change it or get a new code</button>
      : keys && <button type="button" className="btn big ghost" disabled={busy} onClick={() => run(async () => enter(await passkeySignIn()))}>Use a passkey</button>}
  </form><img className="photo" src="/hero-phone.webp" alt="" /></section>;
}
