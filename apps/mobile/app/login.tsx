import type { CodeSent } from "@cashvapas/shared";
import { router } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { api } from "@/lib/api";
import { CodeField } from "@/lib/confirm";
import { PhoneField } from "@/lib/identity";
import { useSession } from "@/lib/session";
import { Button, Input, Problem, Text } from "@/lib/ui";
export default function Login() {
  const { signIn, phoneLogin } = useSession(), [by, setBy] = useState<"phone" | "email">("phone"), [phone, setPhone] = useState(""), [email, setEmail] = useState(""), [agree, setAgree] = useState(false), [code, setCode] = useState(""), [sent, setSent] = useState<CodeSent>(), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const way = phoneLogin ? by : "email", wa = way === "phone";
  async function submit() {
    setBusy(true); setError("");
    try {
      if (!sent) { setCode(""); setSent(await api.requestCode(wa ? { phone } : { email })); }
      else { const r = await api.verifyCode(sent.challengeId, code, wa && agree); await signIn(r.user, r.token!); if (router.canGoBack()) router.back(); else router.replace("/"); }
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 14 }}>
    <Text v="h1">{!sent ? "Sign in" : wa ? "Check WhatsApp" : "Check your email"}</Text><Text>{sent ? `We sent a 6-digit code to ${(wa ? phone : email).trim()}. It works for ten minutes.` : wa ? "New here? This creates your account too." : "Use your campus email to get the higher campus rates."}</Text>
    {sent ? <CodeField value={code} onChange={setCode} dev={sent.devCode} submit={submit} /> : wa ? <PhoneField value={phone} onChange={setPhone} agree={agree} setAgree={setAgree} submit={submit} /> : <Input key="email" label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" autoCorrect={false} onSubmitEditing={submit} />}
    <Problem>{error}</Problem><Button title={sent ? "Sign in" : wa ? "Send code on WhatsApp" : "Email me a code"} onPress={submit} busy={busy} />
    {sent ? <Button light title="Change it or get a new code" onPress={() => { setSent(undefined); setError(""); }} /> : phoneLogin && <Button light title={wa ? "Use email instead" : "Use WhatsApp instead"} onPress={() => { setBy(wa ? "email" : "phone"); setError(""); }} />}</ScrollView></KeyboardAvoidingView>;
}
