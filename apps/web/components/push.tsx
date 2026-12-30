"use client";
import { PUSH_TOPICS, type PushSettings } from "@cashvapas/shared";
import { useEffect, useState } from "react";
import { api } from "@cashvapas/web-ui/api";
import { disablePush, enablePush, pushState, type PushState } from "@/lib/push";
import { Switch } from "@cashvapas/web-ui/form";
import { useUser } from "@cashvapas/web-ui/user";
/** `compact` is the one-button version shown right after someone asks for a drop reminder. */
export function PushCard({ compact }: { compact?: boolean }) {
  const { user } = useUser(), [state, setState] = useState<PushState>("loading"), [s, setS] = useState<PushSettings>(), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { if (user) Promise.all([api.push(), pushState()]).then(([a, b]) => { setS(a); setState(b); }, () => setState("unsupported")); }, [user]);
  if (!s?.publicKey || state === "loading" || (compact && state !== "off")) return null;
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setMsg(""); try { await f(); } catch (e) { setMsg(e instanceof DOMException ? "This browser couldn’t turn notifications on. Try again, or use another browser." : (e as Error).message); } finally { setBusy(false); } };
  const turnOn = () => run(async () => { const r = await enablePush(s.publicKey!); setState(r); if (r === "off") setMsg("You closed the question. Tap again when you’re ready."); });
  if (compact) return <><button className="btn big ghostlight" disabled={busy} onClick={turnOn}>Notify me on this device too</button>{msg && <p role="alert">{msg}</p>}</>;
  return <aside className="pushcard"><h2>{state === "on" ? "Notifications are on" : "Hear it first"}</h2>
    {state === "off" && <><p>Get a notification when cashback unlocks, a withdrawal is paid or a drop is about to start.</p><button className="btn" disabled={busy} onClick={turnOn}>{busy ? "Turning on…" : "Turn on notifications"}</button></>}
    {state === "blocked" && <p>Notifications are blocked for this site. Allow them in your browser’s site settings, then reload this page.</p>}
    {state === "needs_install" && <p>On iPhone, tap Share, then “Add to Home Screen”. Open Cashvapas from there to turn notifications on.</p>}
    {state === "unsupported" && <p>This browser can’t show notifications. We’ll still email you the important ones.</p>}
    {state === "on" && <><p>Everything except drops and failed withdrawals waits until 8am if it happens at night.</p>
      {PUSH_TOPICS.map((t) => { const on = !s.muted.includes(t.id); return <Switch key={t.id} name={t.name} about={t.about} on={on} onChange={() => { const was = s; setS({ ...s, muted: on ? [...s.muted, t.id] : s.muted.filter((m) => m !== t.id) }); run(() => api.setPushTopic(t.id, !on).catch((e) => { setS(was); throw e; })); }} />; })}
      <div className="acts"><button className="btn small" disabled={busy} onClick={() => run(async () => { await api.testPush(); setMsg("Sent. It should arrive in a few seconds."); })}>Send a test</button><button className="btn small ghost" disabled={busy} onClick={() => run(async () => { await disablePush(); setState("off"); })}>Turn off here</button></div></>}
    {msg && <p role="status">{msg}</p>}</aside>;
}
