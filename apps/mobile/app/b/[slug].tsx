import { inr, palette, pct, splitOrder, type Brand, type Offer } from "@pehla/shared";
import { router, Stack, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Share, View } from "react-native";
import { api, WEB_URL } from "@/lib/api";
import { Drops } from "@/lib/drops";
import { useSession } from "@/lib/session";
import { Button, color, font, Matchbox, Problem, tap, Text } from "@/lib/ui";
export default function BrandScreen() {
  const { slug, r } = useLocalSearchParams<{ slug: string; r?: string }>();
  const [d, setD] = useState<{ brand: Brand; offers: Offer[] }>(), [error, setError] = useState("");
  const load = useCallback(() => { setError(""); api.brand(slug).then(setD, (e) => setError(e.message)); }, [slug]);
  useEffect(load, [load]);
  if (!d) return <View style={{ padding: 20, gap: 16 }}>{error ? <><Problem>{error}</Problem><Button title="Try again" onPress={load} /></> : <ActivityIndicator color={color.red} />}</View>;
  const { brand: b, offers } = d, p = palette(b.palette);
  return <ScrollView style={{ backgroundColor: p.ground }} contentContainerStyle={{ flexGrow: 1 }}><Stack.Screen options={{ title: "", headerStyle: { backgroundColor: p.ground } }} />
    <View style={{ alignItems: "center", paddingTop: 12, paddingBottom: 40, transform: [{ rotate: "-3deg" }] }}><Matchbox category={b.category} index={b.palette} name={b.name} width={220} /></View>
    <View style={{ backgroundColor: "#fff", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 10, flexGrow: 1, paddingBottom: 48 }}>
      <View style={{ borderRadius: 16, overflow: "hidden" }}><Drops slug={b.slug} sharedBy={r} /></View>
      <Text v="h1">{b.name}</Text><Text v="soft" style={{ fontSize: 18, lineHeight: 25 }}>{b.tagline}</Text>
      {offers.length ? offers.map((o) => <OfferPanel key={o.id} o={o} sharedBy={r} />) : <Text>There’s no cashback here right now.</Text>}
      {!!b.story && <><Text v="h2" style={{ marginTop: 20 }}>The story</Text><Text>{b.story}</Text></>}</View></ScrollView>;
}
function OfferPanel({ o, sharedBy }: { o: Offer; sharedBy?: string }) {
  const { user } = useSession(), [spend, setSpend] = useState(1000), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const bps = user?.isMember ? o.memberBps : o.publicBps, back = splitOrder(spend * 100, { userBps: bps, sharerBps: 0, platformBps: 0, orderCapPaise: o.orderCapPaise }).cashback;
  async function shop() {
    if (!user) return router.push("/login");
    setBusy(true); setError("");
    try { await WebBrowser.openBrowserAsync((await api.click(o.id, sharedBy)).url); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const share = () => user ? Share.share({ message: `${pct(o.publicBps)} back at ${o.brand.name}: ${WEB_URL}/b/${o.brand.slug}?r=${user.refCode}` }).catch(() => {}) : router.push("/login");
  const row = (k: string, v: string) => <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 16, paddingVertical: 11, borderTopWidth: 1, borderColor: color.line }}><Text v="soft">{k}</Text><Text v="semi" style={{ flexShrink: 1, textAlign: "right" }}>{v}</Text></View>;
  return <View style={{ gap: 14, marginTop: 10 }}><Text v="semi" style={{ fontSize: 19 }}>{o.title}</Text>
    <View style={{ backgroundColor: color.wash, borderRadius: 16, padding: 16, gap: 12 }}><Text>If you spend</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>{[500, 1000, 2500, 5000].map((n) => <Pressable key={n} accessibilityRole="button" accessibilityState={{ selected: n === spend }} onPress={() => { tap(); setSpend(n); }} style={{ flex: 1, minHeight: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: n === spend ? "#3b0d14" : "#fff" }}><Text v="semi" style={{ color: n === spend ? "#fff" : color.ink }}>{inr(n * 100)}</Text></Pressable>)}</View>
      <Text accessibilityLiveRegion="polite"><Text style={{ fontFamily: font.bold, fontSize: 32, lineHeight: 38, color: color.redText }}>{inr(back)}</Text> comes back to you</Text></View>
    <Button title={user ? `Shop and get ${pct(bps)} back` : `Sign in and get ${pct(bps)} back`} onPress={shop} busy={busy} /><Problem>{error}</Problem>
    {o.sharerBps > 0 && <Button light title={`Share and earn ${pct(o.sharerBps)}`} onPress={share} />}
    <View>{!user?.isMember && o.memberBps > o.publicBps && row("With a campus email", `${pct(o.memberBps)} back`)}{row("Unlocks after", `${o.holdDays} days`)}{row("Counts on the first", `${inr(o.orderCapPaise)} of each order`)}{o.coupon && row("Code", o.coupon)}</View>{!!o.details && <Text v="soft">{o.details}</Text>}</View>;
}
