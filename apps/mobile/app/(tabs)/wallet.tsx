import { inr, type Conversion, type Visits, type Wallet } from "@pehla/shared";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/lib/api";
import { useConfirm } from "@/lib/confirm";
import { useSession } from "@/lib/session";
import { Button, color, font, Input, Problem, Row, tap, Text, Trail } from "@/lib/ui";
const day = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
export default function WalletScreen() {
  const top = useSafeAreaInsets().top, { user } = useSession(), guard = useConfirm();
  const [w, setW] = useState<Wallet>(), [v, setV] = useState<Visits>(), [error, setError] = useState(""), [msg, setMsg] = useState(""), [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [refreshing, setRefreshing] = useState(false), [amount, setAmount] = useState(""), [upi, setUpi] = useState("");
  const key = useRef<string>(undefined); // One key per attempt, so a retry can't withdraw twice.
  const load = useCallback(() => Promise.all([api.wallet().then((x) => { setW(x); setError(""); }, (e) => setError(e.message)), api.visits().then(setV, () => {})]), []);
  useFocusEffect(useCallback(() => { setW(undefined); if (user) load(); }, [user, load]));
  if (!user) return <View style={{ flex: 1, paddingTop: top + 32, paddingHorizontal: 20, gap: 16 }}><Text v="h1">Your cashback lives here</Text><Text>Sign in to see what you’ve earned and send it to your UPI.</Text><Button title="Sign in" onPress={() => router.push("/login")} /></View>;
  async function withdraw() {
    setBusy(true); setError(""); setMsg(""); key.current ??= `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    try { const p = Math.round(Number(amount) * 100); if (!(p > 0)) throw Object.assign(new Error("Enter an amount in rupees."), { status: 400 }); await guard(() => api.withdraw(p, upi, key.current!)); key.current = undefined; setMsg(`${inr(p)} is on its way to ${upi}.`); setAmount(""); setOpen(false); await load(); }
    catch (x: any) { if (x.status >= 400 && x.status < 500) key.current = undefined; setError(x.message); } finally { setBusy(false); }
  }
  const can = !!w && w.availablePaise >= w.minPayoutPaise;
  return <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
    <View style={{ backgroundColor: color.night, paddingTop: top + 28, paddingHorizontal: 20, paddingBottom: 26, gap: 8 }}><Text v="semi" style={{ color: color.cream }}>Ready to withdraw</Text>
      {w ? <><Text numberOfLines={1} adjustsFontSizeToFit style={{ color: color.cream, fontFamily: font.display, fontSize: 64, lineHeight: 68, letterSpacing: -1.5 }}>{inr(w.availablePaise)}</Text><Text style={{ color: color.cream, marginBottom: 10 }}>{inr(w.pendingPaise)} more unlocks when return windows close.</Text><Button light disabled={!can} title={!can ? `Withdraw from ${inr(w.minPayoutPaise)}` : open ? "Close" : "Withdraw to UPI"} onPress={() => setOpen(!open)} /></> : !error && <ActivityIndicator color="#fff" />}</View>
    <View style={{ padding: 20, gap: 12 }}>{open && <View style={{ gap: 12, backgroundColor: color.wash, borderRadius: 16, padding: 16 }}><Input label="Amount in rupees" keyboardType="decimal-pad" value={amount} onChangeText={(t) => { key.current = undefined; setAmount(t); }} /><Input label="UPI ID" placeholder="name@bank" autoCapitalize="none" autoCorrect={false} value={upi} onChangeText={(t) => { key.current = undefined; setUpi(t.trim()); }} /><Button title="Withdraw" busy={busy} onPress={withdraw} /></View>}
      <Problem>{error}</Problem>{!!msg && <Text accessibilityLiveRegion="polite" v="semi" style={{ color: color.good }}>{msg}</Text>}
      {w && <><Text v="h2">Your orders</Text>{w.conversions.length ? <View>{w.conversions.map((c) => <Order key={c.id} c={c} />)}</View> : <><Text>Your first cashback will show up here, usually within a day of ordering.</Text><Button title="Find something to buy" onPress={() => router.push("/")} /></>}
        {v && <Missing v={v} reload={load} />}
        {w.payouts.length > 0 && <><Text v="h2" style={{ marginTop: 16 }}>Withdrawals</Text><View>{w.payouts.map((p) => <Row key={p.id} title={p.upi} sub={day(p.createdAt)}><View style={{ alignItems: "flex-end" }}><Text style={{ fontFamily: font.bold }}>{inr(p.amountPaise)}</Text><Text v="soft">{{ requested: "Processing", paid: "Paid", failed: "Money returned" }[p.status]}</Text></View></Row>)}</View></>}</>}</View></ScrollView>;
}
function Order({ c }: { c: Conversion }) {
  const [open, setOpen] = useState(false), waiting = new Date(c.confirmAt) > new Date(), state = c.status === "pending" ? (waiting ? `Unlocks ${day(c.confirmAt)}` : "Unlocking soon") : c.status === "confirmed" ? "Unlocked" : "Order returned", tone = c.status === "confirmed" ? color.good : c.status === "reversed" ? color.soft : color.ink;
  return <View style={{ borderTopWidth: 1, borderColor: color.line }}><Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => { tap(); setOpen(!open); }} style={{ flexDirection: "row", gap: 12, paddingVertical: 14 }}><View style={{ flex: 1 }}><Text v="semi">{c.brandName}</Text><Text v="soft">{c.role === "sharer" ? "A friend bought through your link" : `You spent ${inr(c.amountPaise)}`}</Text></View><View style={{ alignItems: "flex-end" }}><Text style={{ fontFamily: font.bold, color: tone }}>{inr(c.rewardPaise)}</Text><Text v="soft">{state}</Text></View></Pressable>
    {open && <Trail steps={[{ what: c.role === "sharer" ? "Your friend visited the store" : "You visited the store", when: day(c.clickedAt), state: "done" }, { what: c.orderRef ? `The store reported order ${c.orderRef}` : "The store reported the order", when: day(c.createdAt), state: "done" }, ...(c.refundedPaise ? [{ what: `${inr(c.refundedPaise)} was refunded, so your cashback changed`, state: "done" as const }] : []),
      ...(c.status === "reversed" ? [{ what: "The order was returned", state: "off" as const }] : [{ what: c.status === "confirmed" ? "The return window closed" : "The return window closes", when: day(c.confirmAt), state: waiting ? undefined : "done" as const }, { what: "Ready to send to your UPI", state: c.status === "confirmed" ? "done" as const : undefined }])]} />}</View>;
}
const REPORT = { open: "Waiting for the startup", approved: "Approved", declined: "Declined", escalated: "Our team is checking", closed: "Closed" };
function Missing({ v, reload }: { v: Visits; reload: () => unknown }) {
  const [at, setAt] = useState<string>(), [ref, setRef] = useState(""), [pay, setPay] = useState(""), [amt, setAmt] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setError(""); try { await f(); setAt(undefined); setRef(""); setPay(""); setAmt(""); await reload(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const chats = v.visits.filter((x) => x.code), stores = v.visits.filter((x) => !x.code), pick = (id?: string) => { setError(""); setRef(""); setPay(""); setAmt(""); setAt(id); };
  const row = (x: Visits["visits"][number]) => at === x.clickId ? <View key={x.clickId} style={{ gap: 12, paddingVertical: 14, borderTopWidth: 1, borderColor: color.line }}><Text v="semi">{x.brandName}, {x.code ? `code ${x.code}` : `visited ${day(x.at)}`}</Text>{!x.code && <Input label="Order number" maxLength={100} value={ref} onChangeText={setRef} autoCorrect={false} />}<Input label="What you paid, without delivery (₹)" keyboardType="decimal-pad" value={amt} onChangeText={setAmt} />{x.code && <Input label="UPI reference, if you have it" maxLength={40} value={pay} onChangeText={setPay} autoCorrect={false} />}
      <Button title={x.code ? "Tell the seller" : "Report it"} busy={busy} disabled={(!x.code && !ref.trim()) || !(Number(amt) > 0)} onPress={() => run(() => api.reportMissing({ clickId: x.clickId, amountPaise: Math.round(Number(amt) * 100), ...(x.code ? { paymentRef: pay.trim() || undefined } : { orderRef: ref.trim() }) }))} /><Button light title="Cancel" onPress={() => pick()} /></View>
    : <Row key={x.clickId} title={x.brandName} sub={x.code ? `Your code ${x.code}, ${day(x.at)}` : `Visited ${day(x.at)}`} onPress={() => pick(x.clickId)}><Text v="semi" style={{ color: color.redText }}>{x.code ? "I paid" : "Report"}</Text></Row>;
  return <View style={{ backgroundColor: color.wash, borderRadius: 16, padding: 18, gap: 10, marginTop: 18 }}>{chats.length > 0 && <><Text v="h2">Bought in a chat?</Text><Text>Tell us what you paid. The seller has 72 hours to say yes or no, or we approve your cashback.</Text>{chats.map(row)}</>}<Text v="h2">Is an order missing?</Text><Text>Orders usually show up within a day. If yours didn’t, pick the store you visited. It has 72 hours to answer, or we approve your cashback.</Text><Problem>{error}</Problem>
    {v.reports.map((r) => <Row key={r.id} title={`${r.brandName}, ${inr(r.amountPaise)}`} sub={`${REPORT[r.status]}${r.status === "open" ? `, until ${day(r.decideBy)}` : ""}${r.auto ? ", because they didn’t answer in time" : ""}${r.reason ? `: ${r.reason}` : ""}`}>{r.status === "declined" && <Button light title="Ask us" busy={busy} onPress={() => run(() => api.escalateMissing(r.id))} />}</Row>)}
    {stores.map(row)}{!v.visits.length && !v.reports.length && <Text v="soft">Stores you visit in the next 30 days will be listed here.</Text>}</View>;
}
