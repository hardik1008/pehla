import { inr, type Wallet } from "@pehla/shared";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/lib/api";
import { useConfirm } from "@/lib/confirm";
import { useSession } from "@/lib/session";
import { Button, color, font, Input, Problem, Text } from "@/lib/ui";
const day = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
export default function WalletScreen() {
  const top = useSafeAreaInsets().top, { user } = useSession(), guard = useConfirm();
  const [w, setW] = useState<Wallet>(), [error, setError] = useState(""), [msg, setMsg] = useState(""), [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [refreshing, setRefreshing] = useState(false), [amount, setAmount] = useState(""), [upi, setUpi] = useState("");
  const key = useRef<string>(undefined); // One key per attempt, so a retry can't withdraw twice.
  const load = useCallback(() => api.wallet().then((x) => { setW(x); setError(""); }, (e) => setError(e.message)), []);
  useFocusEffect(useCallback(() => { setW(undefined); if (user) load(); }, [user, load]));
  if (!user) return <View style={{ flex: 1, paddingTop: top + 32, paddingHorizontal: 20, gap: 16, backgroundColor: color.gold }}><Text v="h1">Your cashback lives here</Text><Text>Sign in to see what you’ve earned and send it to your UPI.</Text><Button title="Sign in" onPress={() => router.push("/login")} /></View>;
  async function withdraw() {
    setBusy(true); setError(""); setMsg(""); key.current ??= `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    try { const p = Math.round(Number(amount) * 100); if (!(p > 0)) throw Object.assign(new Error("Enter an amount in rupees."), { status: 400 }); await guard(() => api.withdraw(p, upi, key.current!)); key.current = undefined; setMsg(`${inr(p)} is on its way to ${upi}.`); setAmount(""); setOpen(false); await load(); }
    catch (x: any) { if (x.status >= 400 && x.status < 500) key.current = undefined; setError(x.message); } finally { setBusy(false); }
  }
  const row = (id: string, title: string, sub: string, amt: number, state: string, c = color.ink) => <View key={id} accessible style={{ flexDirection: "row", gap: 12, paddingVertical: 14, borderTopWidth: 1, borderColor: color.line }}><View style={{ flex: 1 }}><Text v="semi">{title}</Text><Text v="soft">{sub}</Text></View><View style={{ alignItems: "flex-end" }}><Text style={{ fontFamily: font.bold, color: c }}>{inr(amt)}</Text><Text v="soft">{state}</Text></View></View>;
  const can = !!w && w.availablePaise >= w.minPayoutPaise;
  return <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
    <View style={{ backgroundColor: color.teal, paddingTop: top + 28, paddingHorizontal: 20, paddingBottom: 26, gap: 8 }}><Text v="semi" style={{ color: "#f3fff4" }}>Ready to withdraw</Text>
      {w ? <><Text numberOfLines={1} adjustsFontSizeToFit style={{ color: "#f3fff4", fontFamily: font.bold, fontSize: 60, lineHeight: 68, letterSpacing: -1.5 }}>{inr(w.availablePaise)}</Text><Text style={{ color: "#f3fff4", marginBottom: 10 }}>{inr(w.pendingPaise)} more unlocks when return windows close.</Text><Button light disabled={!can} title={!can ? `Withdraw from ${inr(w.minPayoutPaise)}` : open ? "Close" : "Withdraw to UPI"} onPress={() => setOpen(!open)} /></> : !error && <ActivityIndicator color="#fff" />}</View>
    <View style={{ padding: 20, gap: 12 }}>{open && <View style={{ gap: 12, backgroundColor: color.wash, borderRadius: 16, padding: 16 }}><Input label="Amount in rupees" keyboardType="decimal-pad" value={amount} onChangeText={(t) => { key.current = undefined; setAmount(t); }} /><Input label="UPI ID" placeholder="name@bank" autoCapitalize="none" autoCorrect={false} value={upi} onChangeText={(t) => { key.current = undefined; setUpi(t.trim()); }} /><Button title="Withdraw" busy={busy} onPress={withdraw} /></View>}
      <Problem>{error}</Problem>{!!msg && <Text accessibilityLiveRegion="polite" v="semi" style={{ color: color.good }}>{msg}</Text>}
      {w && <><Text v="h2">Your cashback</Text>{w.conversions.length ? <View>{w.conversions.map((c) => row(c.id, c.brandName, c.role === "sharer" ? "A friend bought through your link" : `You spent ${inr(c.amountPaise)}`, c.rewardPaise, c.status === "pending" ? (new Date(c.confirmAt) > new Date() ? `Unlocks ${day(c.confirmAt)}` : "Unlocking soon") : c.status === "confirmed" ? "Unlocked" : "Order returned", c.status === "confirmed" ? color.good : c.status === "reversed" ? color.soft : color.ink))}</View> : <><Text>Your first cashback will show up here, usually within a day of ordering.</Text><Button title="Find something to buy" onPress={() => router.push("/")} /></>}
        {w.payouts.length > 0 && <><Text v="h2" style={{ marginTop: 16 }}>Withdrawals</Text><View>{w.payouts.map((p) => row(p.id, p.upi, day(p.createdAt), p.amountPaise, { requested: "Processing", paid: "Paid", failed: "Money returned" }[p.status]))}</View></>}</>}</View></ScrollView>;
}
