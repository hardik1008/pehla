import type { CodeSent } from "@cashvapas/shared";
import { useState } from "react";
import { Pressable, Switch, View } from "react-native";
import { api } from "./api";
import { CodeField, useConfirm } from "./confirm";
import { useSession } from "./session";
import { Button, color, Input, Problem, Text } from "./ui";
export const PhoneField = ({ value, onChange, agree, setAgree, submit }: { value: string; onChange: (v: string) => void; agree: boolean; setAgree: (v: boolean) => void; submit: () => void }) => <><Input label="10-digit mobile number" value={value} onChangeText={onChange} keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" maxLength={16} onSubmitEditing={submit} />
  <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}><Text style={{ flex: 1 }}>Send me cashback, withdrawal and drop updates from Cashvapas on WhatsApp. I can stop any time.</Text><Switch accessibilityLabel="WhatsApp updates" value={agree} onValueChange={setAgree} trackColor={{ true: color.good, false: color.line }} /></View></>;
/** Phone, email, WhatsApp updates and other devices, for the Profile tab. */
export function Identity() {
  const { user, setUser, phoneLogin } = useSession(), guard = useConfirm(), [adding, setAdding] = useState<"phone" | "email">(), [value, setValue] = useState(""), [agree, setAgree] = useState(false), [sent, setSent] = useState<CodeSent>(), [code, setCode] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), [msg, setMsg] = useState("");
  if (!user) return null;
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setError(""); setMsg(""); try { await guard(f); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const start = (k?: "phone" | "email") => { setAdding(k); setValue(""); setCode(""); setSent(undefined); setError(""); };
  const submit = () => run(async () => { if (!sent) setSent(await api.linkCode(adding === "phone" ? { phone: value } : { email: value })); else { setUser((await api.link(sent.challengeId, code, agree)).user); start(); } });
  return <View style={{ gap: 12 }}>
    {user.phone && <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}><View style={{ flex: 1 }}><Text v="semi">WhatsApp updates</Text><Text v="soft">Cashback, withdrawals and the drops you picked</Text></View><Switch accessibilityLabel="WhatsApp updates" value={user.whatsapp} trackColor={{ true: color.good, false: color.line }} onValueChange={(on) => run(async () => { await api.setWhatsapp(on); setUser({ ...user, whatsapp: on }); })} /></View>}
    {adding ? <View style={{ backgroundColor: color.wash, borderRadius: 16, padding: 16, gap: 12 }}>{sent ? <CodeField value={code} onChange={setCode} dev={sent.devCode} submit={submit} /> : adding === "phone" ? <PhoneField value={value} onChange={setValue} agree={agree} setAgree={setAgree} submit={submit} /> : <Input label="Email" value={value} onChangeText={setValue} keyboardType="email-address" autoCapitalize="none" autoComplete="email" autoCorrect={false} onSubmitEditing={submit} />}
      <Button title={sent ? "Add it" : "Send code"} busy={busy} onPress={submit} /><Pressable accessibilityRole="button" onPress={() => start()} style={{ minHeight: 44, justifyContent: "center", alignItems: "center" }}><Text v="semi">Cancel</Text></Pressable></View>
      : <>{!user.phone && phoneLogin && <Button light title="Add your WhatsApp number" onPress={() => start("phone")} />}{!user.email && <Button light title="Add your campus email" onPress={() => start("email")} />}</>}
    <Button light title="Sign out other devices" busy={busy && !adding} onPress={() => run(async () => { await api.revokeSession(null); setMsg("Every other device is signed out."); })} />
    <Problem>{error}</Problem>{!!msg && <Text accessibilityLiveRegion="polite" v="semi" style={{ color: color.good }}>{msg}</Text>}</View>;
}
