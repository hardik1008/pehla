import { inr, points } from "@cashvapas/shared";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Platform, ScrollView } from "react-native";
import { api } from "@/lib/api";
import { useConfirm } from "@/lib/confirm";
import { useSession } from "@/lib/session";
import { Button, color, Problem, Text } from "@/lib/ui";
/** Both app stores require this to be possible inside the app. */
export default function DeleteAccount() {
  const { user, signOut } = useSession(), guard = useConfirm(), [b, setB] = useState<{ availablePaise: number; pendingPaise: number; pointsPaise: number }>(), [error, setError] = useState(""), [busy, setBusy] = useState(false), [done, setDone] = useState(false), money = b ? b.availablePaise + b.pendingPaise : 0, total = money + (b?.pointsPaise ?? 0), lost = [money > 0 && inr(money), !!b?.pointsPaise && points(b.pointsPaise)].filter(Boolean).join(" and ");
  const load = useCallback(() => api.leaving().then(setB, (e) => setError(e.message)), []);
  useEffect(() => { if (user) load(); }, [user, load]);
  const remove = async () => { setBusy(true); setError(""); try { await guard(() => api.deleteAccount(total)); setDone(true); await signOut(); } catch (e) { setError((e as Error).message); await load(); } finally { setBusy(false); } };
  const ask = () => Platform.OS === "web" ? remove() : Alert.alert("Delete your account?", "This can’t be undone.", [{ text: "Keep it", style: "cancel" }, { text: "Delete", style: "destructive", onPress: remove }]);
  return <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>{done ? <><Text v="h1">Your account is deleted</Text><Text>You’re signed out everywhere. Thank you for backing new startups.</Text><Button title="Done" onPress={() => router.replace("/")} /></> : <><Text v="h1">Delete your account</Text>
    <Text>We remove your name, email, phone number, saved startups, and the text of your reviews. Indian tax and accounting law makes us keep order and payment records, with nothing in them that says who you are.</Text>
    {!user ? <Button title="Sign in" onPress={() => router.push("/login")} /> : !b ? !error && <ActivityIndicator color={color.red} /> : <>{total > 0 && <Text v="semi" style={{ color: color.redText }}>You’ll lose {lost}.{money > 0 ? ` ${inr(b.availablePaise)} is ready to withdraw and ${inr(b.pendingPaise)} is waiting to unlock.` : ""}</Text>}{b.availablePaise >= 100_00 && <Button light title="Withdraw it first" onPress={() => router.push("/wallet")} />}<Button title={total > 0 ? `Delete and lose ${lost}` : "Delete my account"} busy={busy} onPress={ask} /></>}<Problem>{error}</Problem></>}</ScrollView>;
}
