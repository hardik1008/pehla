import type { CodeSent } from "@cashvapas/shared";
import { createContext, useCallback, useContext, useRef, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, View } from "react-native";
import { api } from "./api";
import { Button, Input, Problem, Text } from "./ui";
type Guard = <T>(f: () => Promise<T>) => Promise<T>;
const C = createContext<Guard>((f) => f());
/** Runs a sensitive action. If the server wants proof it's really them, asks for a code, then runs it again. */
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
  const done = (ok: boolean) => { setOpen(false); if (ok) waiting.current?.ok(); else waiting.current?.no(Object.assign(new Error("Nothing was changed, because you didn’t confirm it was you."), { status: 403 })); };
  return <C value={guard}>{children}<Modal visible={open} transparent animationType="slide" onRequestClose={() => done(false)}>{open && <Ask done={done} />}</Modal></C>;
}
function Ask({ done }: { done: (ok: boolean) => void }) {
  const [sent, setSent] = useState<CodeSent & { sentTo: string }>(), [code, setCode] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); setError(""); try { if (!sent) setSent(await api.confirmCode()); else { await api.confirm(sent.challengeId, code); done(true); return; } } catch (e) { setError((e as Error).message); } setBusy(false); };
  return <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(26,19,18,0.55)" }}><View accessibilityViewIsModal style={{ backgroundColor: "#fff", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 40, gap: 14 }}>
    <Text v="h2">Confirm it’s you</Text><Text>{sent ? `We sent a 6-digit code to your ${sent.sentTo.includes("@") ? "email, " : ""}${sent.sentTo}.` : "We check before money moves or your account changes. It lasts ten minutes."}</Text>
    {sent && <CodeField value={code} onChange={setCode} dev={sent.devCode} submit={go} />}<Problem>{error}</Problem>
    <Button title={sent ? "Confirm" : "Send me a code"} busy={busy} onPress={go} /><Button light title="Cancel" onPress={() => done(false)} /></View></KeyboardAvoidingView>;
}
export const CodeField = ({ value, onChange, dev, submit }: { value: string; onChange: (v: string) => void; dev?: string; submit: () => void }) => <><Input label="Code" value={value} onChangeText={(t) => onChange(t.replace(/\D/g, ""))} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={6} autoFocus onSubmitEditing={submit} />{!!dev && <Text v="soft">Development only: your code is {dev}</Text>}</>;
