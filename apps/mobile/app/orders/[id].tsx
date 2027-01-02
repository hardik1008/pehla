import { inr, orderFacts, orderNotes, standing, type MyPlaceOrder } from "@cashvapas/shared";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { AppState, View } from "react-native";
import { api } from "@/lib/api";
import { Ask } from "@/lib/ask";
import { Lines } from "@/lib/goods";
import { Fact, Pick, Screen, SignedIn, Waiting } from "@/lib/screen";
import { Button, color, font, Input, Link, Problem, Text } from "@/lib/ui";
const day = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short" }), clock = (s: string) => new Date(s).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const box = { backgroundColor: color.wash, borderRadius: 16, padding: 16, gap: 12 } as const;
export default function OrderScreen() { const { id } = useLocalSearchParams<{ id: string }>(); return <SignedIn title="Your order" why="Sign in with the account you ordered with."><Order key={id} id={id} /></SignedIn>; }
/** One order from a scanned code. Looks again every few seconds, because the other person is answering on their own phone. */
function Order({ id }: { id: string }) {
  const [o, setO] = useState<MyPlaceOrder>(), [gone, setGone] = useState(false), [lost, setLost] = useState(""), [error, setError] = useState(""), [open, setOpen] = useState<"got" | "paid" | "cancel" | "report">(), [busy, setBusy] = useState(false);
  // An answer asked for before a tap must not bring the old order back.
  const turn = useRef(0), moving = !o || o.status === "waiting" || o.payment === "checking" || o.can.hand;
  const load = useCallback(async () => { const mine = ++turn.current; try { const r = await api.myPlaceOrder(id); if (mine === turn.current) { setO(r); setLost(""); } } catch (e: any) { if (mine === turn.current) { if (e.status === 404 || e.status === 400) setGone(true); else setLost(e.message); } } }, [id]);
  useFocusEffect(useCallback(() => { if (gone) return; load(); const t = setInterval(() => { if (AppState.currentState !== "background") load(); }, moving ? 4000 : 30_000); return () => clearInterval(t); }, [gone, moving, load]));
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setError(""); try { await f(); setOpen(undefined); } catch (e) { setError((e as Error).message); } finally { await load(); setBusy(false); } }, shut = () => setOpen(undefined);
  if (gone) return <Screen title="Your order"><Text>We can’t find that order. Make sure you’re signed in with the account you ordered with.</Text><Button title="See your orders" onPress={() => router.replace("/orders")} /></Screen>;
  if (!o) return <Screen title="Your order"><Waiting error={lost} again={load} /></Screen>;
  const { said, lines, report } = orderNotes(o), pays = o.status === "waiting" && !o.can.agree && o.payment !== "checking";
  return <Screen refresh={load}><View accessibilityLiveRegion="polite"><Text v="h1">{standing(o).line}</Text></View><Text v="soft">{o.brandName}, {o.place}, {day(o.createdAt)}</Text>{!!lost && <Problem>We can’t check for news right now. We’ll keep trying.</Problem>}<Problem>{error}</Problem>
    {(o.status === "waiting" || o.status === "expired") && o.payment !== "checking" && <View style={{ ...box, alignItems: "center", paddingVertical: 22 }}><Text>Show this to the seller</Text><Text selectable accessibilityLabel={`Code ${o.code.split("").join(" ")}`} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: font.display, fontSize: 46, lineHeight: 54, letterSpacing: 4, color: color.redText }}>{o.code}</Text><Text>Your bill: <Text v="semi">{inr(o.amountPaise)}</Text></Text></View>}
    {o.can.agree && <><Text>You entered {inr(o.amountPaise)}. If {inr(o.offeredPaise!)} is right, you get <Text v="semi">{inr(o.cashback.paise)}</Text>.</Text><Button title={`${inr(o.offeredPaise!)} is right`} busy={busy} onPress={() => run(() => api.agreeAmount(o.id, o.offeredPaise!))} /></>}
    {pays && <>{said ? <Text>{said} You get <Text v="semi">{inr(o.cashback.paise)}</Text> once {o.brandName} confirms they have the money.</Text> : <Text>Pay {o.brandName} {inr(o.amountPaise)} yourself, in cash or by UPI. You get <Text v="semi">{inr(o.cashback.paise)}</Text> once they confirm.</Text>}
      {open === "paid" ? <Paid o={o} busy={busy} close={shut} send={(p) => run(() => api.sayPaid(o.id, p))} /> : <Button light={!!said} title={said ? "Change how you paid" : "I’ve paid"} onPress={() => setOpen("paid")} />}
      <Text v="soft">This waits for the seller until {clock(o.expiresAt)}.{!o.can.report && " If you paid and they don’t confirm within 10 minutes, you can tell us here."}</Text></>}
    {lines.map((x) => <Text key={x}>{x}</Text>)}{o.can.hand && (open === "got" ? <View style={box}><Text>Say this only once you have everything. If something is missing, ask the seller first, or get help below.</Text><Button title="Yes, I have it all" busy={busy} onPress={() => run(() => api.gotPlaceOrder(o.id))} /><Button light title="Back" onPress={shut} /></View> : <Button light title="I have my order" onPress={() => setOpen("got")} />)}{(o.status === "accepted" || o.cashback.status === "reversed") && <Button title="Open your wallet" onPress={() => router.dismissTo("/wallet")} />}
    {o.can.report && (open === "report" ? <View style={box}><Text>{report.why}</Text><Button title={report.yes} busy={busy} onPress={() => run(() => api.reportPlaceOrder(o.id))} /><Button light title="Back" onPress={shut} /></View> : <Link title={report.ask} onPress={() => setOpen("report")} />)}
    {o.can.cancel && o.status === "waiting" && (open === "cancel" ? <View style={box}><Text>{said ? "If you did pay, don’t cancel. You’d lose the cashback, and the seller couldn’t confirm it any more." : "Only cancel if you aren’t buying. You can always scan the code again."}</Text><Button title="Cancel the order" busy={busy} onPress={() => run(() => api.cancelPlaceOrder(o.id))} /><Button light title="Keep it" onPress={shut} /></View> : <Link title="Cancel this order" onPress={() => setOpen("cancel")} />)}
    {o.items.length > 0 && <><Text v="h2" style={{ marginTop: 10 }}>What you bought</Text><Lines items={o.items} /></>}<Text v="h2" style={{ marginTop: 10 }}>Where it stands</Text><View><Fact k="Bill" v={inr(o.amountPaise)} />{orderFacts(o).map(([k, v]) => <Fact key={k} k={k} v={v} />)}<Fact k="Code" v={o.code} /></View><Ask topic="order" orderId={o.id} label="Get help with this order" /></Screen>;
}
function Paid({ o, busy, close, send }: { o: MyPlaceOrder; busy: boolean; close: () => void; send: (p: { method: "cash" | "upi"; paymentRef?: string }) => void }) {
  const [how, setHow] = useState<"cash" | "upi">(o.method ?? "upi"), [ref, setRef] = useState(o.paymentRef ?? "");
  return <View style={box}><Text v="semi">How did you pay?</Text><Pick label="How did you pay?" of={[["upi", "UPI"], ["cash", "Cash"]]} value={how} set={setHow} />{how === "upi" && <><Input label="UPI reference number, if you have it" maxLength={40} autoCorrect={false} autoCapitalize="characters" value={ref} onChangeText={setRef} /><Text v="soft">It’s in your payment app, and helps the seller find your payment. Don’t enter your UPI ID or PIN.</Text></>}
    <Button title="Tell the seller" busy={busy} onPress={() => send({ method: how, ...(how === "upi" && ref.trim() ? { paymentRef: ref.trim() } : {}) })} /><Button light title="Back" onPress={close} /></View>;
}
