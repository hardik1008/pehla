import { inr, pct, splitOrder, type PlacePage } from "@cashvapas/shared";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { api } from "@/lib/api";
import { newKey } from "@/lib/links";
import { Fact, Screen, Waiting } from "@/lib/screen";
import { useSession } from "@/lib/session";
import { Button, color, font, Input, Link, Problem, tap, Text } from "@/lib/ui";
const MAX = 100_000;
/** Scanned at a counter: today's cashback, then the bill. Nothing here says anything has been paid. */
export default function Bill() {
  const code = String(useLocalSearchParams<{ code: string }>().code).toUpperCase(), { user, who } = useSession();
  const [p, setP] = useState<PlacePage>(), [gone, setGone] = useState(""), [lost, setLost] = useState(""), [error, setError] = useState(""), [rupees, setRupees] = useState(""), [chosen, setChosen] = useState<string>(), [skipDrop, setSkipDrop] = useState(false), [busy, setBusy] = useState(false);
  // One key per attempt: a retry after a lost connection can't make two orders.
  const key = useRef<string>(undefined), turn = useRef(0);
  const load = useCallback(async () => { const t = ++turn.current; setLost(""); try { const r = await api.place(code); if (t === turn.current) setP(r); } catch (e: any) { if (t === turn.current) (e.status === 404 || e.status === 400 ? setGone : setLost)(e.message); } }, [code]);
  useEffect(() => { load(); }, [load, user?.id]);
  if (gone) return <Screen title="No cashback here"><Text>{gone}</Text><Button title="See what’s selling" onPress={() => router.dismissTo("/")} /></Screen>;
  if (!p) return <Screen title="Cashback at this stall"><Waiting error={lost} again={load} /></Screen>;
  const head = <Text v="soft">{p.place}</Text>, about = () => router.push(`/b/${p.brand.slug}`);
  if (p.waitingId) return <Screen title={p.brand.name}>{head}<Text>You already have an order waiting here. Finish or cancel it before you start another.</Text><Button title="Open your order" onPress={() => router.replace(`/orders/${p.waitingId}`)} /></Screen>;
  if (!p.offers.length) return <Screen title={p.brand.name}>{head}<Text v="h2">No cashback here right now</Text><Text>Pay the seller as usual. This purchase won’t earn anything.</Text><Button light title={`About ${p.brand.name}`} onPress={about} /></Screen>;
  if (p.holdingDrop && !skipDrop) return <Screen title={p.brand.name}>{head}<Text v="h2">You’re holding a drop place here</Text><Text>To get the drop’s rate, order the way the drop says. Entering your bill here gives you the usual rate instead.</Text><Button title="Go to the drop" onPress={about} /><Link title="Use the usual rate" onPress={() => setSkipDrop(true)} /></Screen>;
  const rate = (o: PlacePage["offers"][number]) => (user?.isMember ? o.memberBps : o.publicBps), best = p.offers.reduce((a, b) => (rate(b) > rate(a) ? b : a)), o = p.offers.find((x) => x.id === chosen) ?? best;
  const paise = Math.round(Number(rupees) * 100), ok = paise >= 100 && paise <= MAX * 100, get = ok ? splitOrder(paise, { reward: "cash", userBps: rate(o), sharerBps: 0, platformBps: 0, orderCapPaise: o.orderCapPaise }).cashback : 0;
  async function send() {
    if (busy) return; setBusy(true); setError("");
    try {
      // What they typed stays here while they sign in on top of it.
      if (!(await who())) return router.push("/login");
      key.current ??= newKey(); const { id } = await api.placeOrder(code, { offerId: o.id, amountPaise: paise, key: key.current }); router.replace(`/orders/${id}`);
    } catch (x: any) { if (x.status >= 400 && x.status < 500) key.current = undefined; setError(x.message); if (x.code === "waiting" || x.status === 404) load(); } finally { setBusy(false); }
  }
  return <Screen title={p.brand.name}>{head}<View style={{ backgroundColor: color.wash, borderRadius: 16, padding: 18 }}><Text style={{ fontFamily: font.display, fontSize: 38, lineHeight: 44, color: color.redText }}>{pct(rate(o))} back</Text><Text>{o.title}</Text></View>
    {p.offers.length > 1 && <View accessibilityRole="radiogroup" accessibilityLabel="Which offer?" style={{ gap: 8 }}>{p.offers.map((x) => <Pressable key={x.id} accessibilityRole="radio" accessibilityState={{ checked: x.id === o.id }} onPress={() => { tap(); key.current = undefined; setChosen(x.id); }} style={{ borderWidth: 2, borderColor: x.id === o.id ? color.ink : color.line, borderRadius: 12, padding: 14 }}><Text v="semi">{x.title}</Text><Text v="soft">{pct(rate(x))} back</Text></Pressable>)}</View>}
    {!!o.details && <Text>{o.details}</Text>}<Input label="Your bill (₹)" keyboardType="decimal-pad" value={rupees} onChangeText={(t) => { key.current = undefined; setRupees(t); }} style={{ fontSize: 26, minHeight: 62, fontFamily: font.bold }} />
    <Text accessibilityLiveRegion="polite">{ok ? <>You get <Text v="semi">{inr(get)}</Text> once the seller confirms</> : paise > MAX * 100 ? `Bills can be up to ${inr(MAX * 100)}.` : "Enter the full amount to see your cashback."}</Text>
    <Problem>{error}</Problem><Button title={user ? "Continue" : "Sign in to continue"} busy={busy} disabled={!ok} onPress={send} /><Text v="soft">You pay the seller yourself, as usual. Cashvapas doesn’t take this payment.</Text>
    <View>{!user?.isMember && o.memberBps > o.publicBps && <Fact k="With a campus email" v={`${pct(o.memberBps)} back`} />}<Fact k="Unlocks" v={`${o.holdDays === 1 ? "1 day" : `${o.holdDays} days`} after the seller confirms`} /><Fact k="Counts on the first" v={`${inr(o.orderCapPaise)} of each order`} /></View></Screen>;
}
