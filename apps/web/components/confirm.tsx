"use client";
import type { CodeSent } from "@pehla/shared";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { passkeyConfirm, passkeysWork } from "@/lib/passkey";
import { CodeInput } from "./ui";
type Guard = <T>(f: () => Promise<T>) => Promise<T>;
const C = createContext<Guard>((f) => f());
/** Runs a sensitive action. If the server wants proof it's really them, asks for it, then runs the action again. */
export const useConfirm = () => useContext(C);
export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false), waiting = useRef<{ ok: () => void; no: (e: Error) => void }>(undefined);
  const guard = useCallback<Guard>(async (f) => {
    try { return await f(); } catch (e: any) {
      if (e?.code !== "confirm_identity") throw e;
      await new Promise<void>((ok, no) => { waiting.current = { ok, no }; setOpen(true); });
      return f();
    }
  }, []);
  const done = (ok: boolean) => { setOpen(false); ok ? waiting.current?.ok() : waiting.current?.no(new Error("Nothing was changed, because you didn’t confirm it was you.")); };
  return <C value={guard}>{children}{open && <Ask done={done} />}</C>;
}
function Ask({ done }: { done: (ok: boolean) => void }) {
  const box = useRef<HTMLDialogElement>(null), [sent, setSent] = useState<CodeSent & { sentTo: string }>(), [code, setCode] = useState(""), [keys, setKeys] = useState(false), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { box.current?.showModal(); api.security().then((s) => setKeys(s.passkeys.length > 0 && passkeysWork()), () => {}); }, []);
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setError(""); try { await f(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  return <dialog ref={box} className="confirm" aria-labelledby="confirm-title" onCancel={(e) => { e.preventDefault(); done(false); }}>
    <form onSubmit={(e) => { e.preventDefault(); run(async () => { if (!sent) return setSent(await api.confirmCode()); await api.confirm(sent.challengeId, code); done(true); }); }}>
      <h2 id="confirm-title">Confirm it’s you</h2><p>{sent ? `We sent a 6-digit code to your ${sent.sentTo.includes("@") ? "email, " : ""}${sent.sentTo}.` : "We check before money moves or your account changes. It lasts ten minutes."}</p>
      {keys && !sent && <button type="button" className="btn big" disabled={busy} onClick={() => run(async () => { await passkeyConfirm(); done(true); })}>Use your passkey</button>}
      {sent && <CodeInput value={code} onChange={setCode} dev={sent.devCode} />}
      {error && <p role="alert" className="error">{error}</p>}
      <button className={`btn big ${keys && !sent ? "ghost" : ""}`} disabled={busy}>{busy ? "One moment…" : sent ? "Confirm" : "Send me a code"}</button>
      <button type="button" className="link" onClick={() => done(false)}>Cancel</button></form></dialog>;
}
