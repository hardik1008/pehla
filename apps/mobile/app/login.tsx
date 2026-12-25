import { router } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Button, Input, Problem, Text } from "@/lib/ui";
export default function Login() {
  const { signIn } = useSession(), [email, setEmail] = useState(""), [code, setCode] = useState(""), [sent, setSent] = useState(false), [dev, setDev] = useState<string>(), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit() {
    setBusy(true); setError("");
    try {
      if (!sent) { setDev((await api.requestCode(email)).devCode); setSent(true); }
      else { const r = await api.verifyCode(email, code); await signIn(r.user, r.token!); if (router.canGoBack()) router.back(); else router.replace("/"); }
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 14 }}>
    <Text v="h1">{sent ? "Check your email" : "Sign in"}</Text><Text>{sent ? `We sent a 6-digit code to ${email.trim()}.` : "Use your campus email to get the higher campus rates."}</Text>
    {sent ? <Input key="code" label="Code" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, ""))} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={6} autoFocus onSubmitEditing={submit} /> : <Input key="email" label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" autoCorrect={false} onSubmitEditing={submit} />}
    {dev && <Text v="soft">Development only: your code is {dev}</Text>}<Problem>{error}</Problem><Button title={sent ? "Sign in" : "Email me a code"} onPress={submit} busy={busy} />
    {sent && <Button light title="Use a different email" onPress={() => { setSent(false); setCode(""); setError(""); setDev(undefined); }} />}</ScrollView></KeyboardAvoidingView>;
}
