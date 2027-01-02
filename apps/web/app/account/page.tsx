"use client";
import type { CodeSent, Security } from "@cashvapas/shared";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useConfirm } from "@cashvapas/web-ui/confirm";
import { CodeInput, Switch } from "@cashvapas/web-ui/form";
import { useRequireUser, useUser } from "@cashvapas/web-ui/user";
import { api } from "@cashvapas/web-ui/api";
import { passkeyAdd, passkeysWork } from "@cashvapas/web-ui/passkey";
import { disablePush } from "@/lib/push";
const day = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
export default function Account() {
  const user = useRequireUser(), { setUser, phoneLogin } = useUser(), guard = useConfirm();
  const [s, setS] = useState<Security>(), [error, setError] = useState(""), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false), [adding, setAdding] = useState<"phone" | "email">();
  const load = useCallback(() => api.security().then(setS, (e) => setError(e.message)), []);
  useEffect(() => { if (user) load(); }, [user?.id, load]);
  if (!user || !s) return <section className="band"><h1>Your account</h1>{error ? <p role="alert" className="error">{error}</p> : <p aria-busy>Loading…</p>}</section>;
  const run = async (f: () => Promise<unknown>, done = "") => { setBusy(true); setError(""); setMsg(""); try { await guard(f); setMsg(done); await load(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const contact = (kind: "phone" | "email", name: string, value: string | null, why: string) => <li><div><b>{name}</b><span>{value ?? why}</span></div>{!value && adding !== kind && (kind === "email" || phoneLogin) && <button className="btn small ghost" onClick={() => setAdding(kind)}>Add</button>}</li>;
  return <section className="band"><div className="column"><h1>Your account</h1>
    {error && <p role="alert" className="error">{error}</p>}{msg && <p role="status">{msg}</p>}
    <h2>Ways to reach you</h2><ul className="rows">
      {contact("phone", "WhatsApp number", user.phone && `+91 ${user.phone.slice(3)}`, "Sign in with it and get updates there")}
      {contact("email", "Email", user.email, "Add your campus email to get the higher campus rates")}</ul>
    <p className="soft">We use a campus email only to check that you study there and to give you the campus rates. Startups never see it, and neither do other shoppers.</p>
    {adding && <Add kind={adding} close={() => setAdding(undefined)} />}
    {user.phone && <Switch name="WhatsApp updates" about="Cashback, withdrawals and the drops you picked. Reply STOP any time." on={user.whatsapp} onChange={() => { const on = !user.whatsapp; run(async () => { await api.setWhatsapp(on); setUser({ ...user, whatsapp: on }); }); }} />}
    <p className="soft">Choose which topics you hear about on the <Link href="/updates">Updates page</Link>.</p>
    <h2>Passkeys</h2><p>Sign in with your fingerprint, face or screen lock. Unlike a code, nobody can trick you into sharing it.</p>
    {s.passkeys.length > 0 && <ul className="rows">{s.passkeys.map((k) => <li key={k.id}><div><b>{k.name}</b><span>Added {day(k.createdAt)}{k.usedAt && `, last used ${day(k.usedAt)}`}</span></div><button className="btn small ghost" disabled={busy} onClick={() => { if (confirm("Remove this passkey? It will stop working for sign-in.")) run(() => api.removePasskey(k.id), "Passkey removed."); }}>Remove</button></li>)}</ul>}
    {passkeysWork() ? <button className={`btn ${s.passkeys.length ? "ghost" : ""}`} disabled={busy} onClick={() => run(passkeyAdd, "Passkey added. Use it next time you sign in.")}>{s.passkeys.length ? "Add another passkey" : "Add a passkey"}</button> : <p className="soft">This browser doesn’t support passkeys.</p>}
    <h2>Where you’re signed in</h2><ul className="rows">{s.sessions.map((x) => <li key={x.id}><div><b>{x.label}</b><span>{x.current ? "This device" : `Last used ${day(x.seenAt)}`}</span></div>{!x.current && <button className="btn small ghost" disabled={busy} onClick={() => run(() => api.revokeSession(x.id), `${x.label} is signed out.`)}>Sign out</button>}</li>)}</ul>
    <div className="acts">{s.sessions.length > 1 && <button className="btn ghost" disabled={busy} onClick={() => run(() => api.revokeSession(null), "Every other device is signed out.")}>Sign out everywhere else</button>}
      <button className="btn" onClick={async () => { await disablePush().catch(() => {}); await api.logout().catch(() => {}); setUser(null); }}>Sign out</button></div>
    <h2>Your data</h2><p>Download everything we hold about you: orders, visits, withdrawals and reviews.</p><button className="btn ghost" disabled={busy} onClick={() => run(async () => { const url = URL.createObjectURL(new Blob([JSON.stringify(await api.exportData(), null, 2)], { type: "application/json" })), a = document.createElement("a"); a.href = url; a.download = "my-cashvapas-data.json"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000); }, "Your file is downloading.")}>Download my data</button>
    <h2>Delete your account</h2><p>This removes your name, contact details and history. <Link href="/delete-account">Delete your account</Link></p></div></section>;
}
function Add({ kind, close }: { kind: "phone" | "email"; close: () => void }) {
  const { setUser } = useUser(), guard = useConfirm(), [value, setValue] = useState(""), [agree, setAgree] = useState(false), [sent, setSent] = useState<CodeSent>(), [code, setCode] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false), phone = kind === "phone";
  return <form className="addform" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError("");
    try { if (!sent) setSent(await guard(() => api.linkCode(phone ? { phone: value } : { email: value }))); else { setUser((await guard(() => api.link(sent.challengeId, code, agree))).user); close(); } } catch (x) { setError((x as Error).message); } finally { setBusy(false); } }}>
    {sent ? <><p>We sent a code to {value}.</p><CodeInput value={code} onChange={setCode} dev={sent.devCode} /></> : <><label htmlFor="add">{phone ? "10-digit mobile number" : "Email address"}</label><input id="add" autoFocus required type={phone ? "tel" : "email"} autoComplete={phone ? "tel-national" : "email"} value={value} onChange={(e) => setValue(e.target.value)} />
      {phone && <label className="agree"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>Send me cashback, withdrawal and drop updates from Cashvapas on WhatsApp. I can stop any time.</span></label>}</>}
    {error && <p role="alert" className="error">{error}</p>}
    <div className="acts"><button className="btn" disabled={busy}>{busy ? "One moment…" : sent ? "Add it" : "Send code"}</button><button type="button" className="btn ghost" onClick={close}>Cancel</button></div></form>;
}
