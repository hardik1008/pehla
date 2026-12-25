import { countdown, dropState, inr, matchesSvg, pct, type Drop, type MyDrops } from "@pehla/shared";
import { router, useFocusEffect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Pressable, View } from "react-native";
import { SvgXml } from "react-native-svg";
import { api } from "./api";
import { enablePush } from "./push";
import { useSession } from "./session";
import { Button, color, font, Label, Text } from "./ui";
/** Live and upcoming drops. Polls only while this screen is open and the app is in front. */
export function Drops({ slug, sharedBy }: { slug?: string; sharedBy?: string }) {
  const { user } = useSession(), skew = useRef(0);
  const [items, setItems] = useState<Drop[]>([]), [mine, setMine] = useState<MyDrops>(), [now, setNow] = useState(Date.now()), [busy, setBusy] = useState(""), [msg, setMsg] = useState<{ id: string; text: string }>();
  const loadMine = useCallback(() => (user ? api.myDrops().then(setMine, () => {}) : setMine(undefined)), [user]);
  useEffect(() => { loadMine(); }, [loadMine]);
  useFocusEffect(useCallback(() => {
    let stop = false, timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (AppState.currentState !== "background") try { const d = await api.drops(); if (stop) return; skew.current = Date.parse(d.now) - Date.now(); setNow(Date.parse(d.now)); setItems(d.items); } catch { /* the next poll tries again */ }
      if (!stop) timer = setTimeout(poll, 3000 + Math.random() * 1000);
    };
    poll(); loadMine();
    const tick = setInterval(() => setNow(Date.now() + skew.current), 1000);
    return () => { stop = true; clearTimeout(timer); clearInterval(tick); };
  }, [loadMine]));
  const shown = items.filter((d) => (!slug || d.brand.slug === slug) && dropState(d, now, mine) !== "ended");
  if (!shown.length) return null;
  async function act(d: Drop, what: () => Promise<unknown>) {
    if (!user) return router.push("/login");
    setBusy(d.id); setMsg(undefined);
    try { await what(); } catch (e) { setMsg({ id: d.id, text: (e as Error).message }); }
    await loadMine(); setBusy("");
  }
  const cream = "#fff3df", dim = "#e8c9bd";
  return <View style={{ backgroundColor: "#3b0d14", padding: 16, gap: 28 }}>{shown.map((d) => {
    const s = dropState(d, now, mine), claim = mine?.claims.find((c) => c.dropId === d.id), reminded = !!mine?.reminders.includes(d.id);
    const go = () => act(d, async () => { const { url } = await api.claimDrop(d.id, sharedBy); await WebBrowser.openBrowserAsync(url); });
    const note = s === "live" ? `We hold your place for ${d.holdMinutes} minutes.` : s === "held" ? "Order before the time runs out to keep this rate." : s === "upcoming" ? "We’ll tell you ten minutes before." : s === "sold_out" ? "All taken. A place reopens if someone doesn’t order." : "You got one. It’s in your wallet.";
    return <View key={d.id} style={{ gap: 12 }}><Pressable disabled={!!slug} accessibilityRole={slug ? undefined : "link"} onPress={() => router.push(`/b/${d.brand.slug}`)} style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
        {!slug && <View style={{ width: 84, borderRadius: 8, overflow: "hidden" }}><Label category={d.brand.category} index={d.brand.palette} /></View>}
        <View style={{ flex: 1, gap: 4 }}><Text v="h2" style={{ color: cream, fontSize: 27, lineHeight: 30 }}>{pct(d.bps)} back{slug ? "" : ` at ${d.brand.name}`}</Text><Text style={{ color: dim, fontSize: 15, lineHeight: 20 }}>For the first {d.slots} buyers, on up to {inr(d.orderCapPaise)}</Text></View></Pressable>
      <View accessible={false} style={{ aspectRatio: 360 / 124, width: "100%", maxWidth: 420 }}><SvgXml xml={matchesSvg(d.left, d.slots)} width="100%" height="100%" /></View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}><Text style={{ color: cream, fontFamily: font.bold }}>{s === "upcoming" ? `${d.slots} places` : `${d.left} of ${d.slots} left`}</Text><Text style={{ color: cream, fontVariant: ["tabular-nums"] }}>{s === "upcoming" ? `Starts in ${countdown(Date.parse(d.startsAt) - now)}` : s === "held" ? `Held for ${countdown(Date.parse(claim!.expiresAt) - now)}` : `Ends in ${countdown(Date.parse(d.endsAt) - now)}`}</Text></View>
      {s === "live" && <Button gold title="Claim a place" busy={busy === d.id} onPress={go} />}{s === "held" && <Button gold title="Go to the store" busy={busy === d.id} onPress={go} />}{s === "upcoming" && <Button gold title={reminded ? "We’ll remind you" : "Remind me"} busy={busy === d.id} onPress={() => act(d, async () => { await api.remindDrop(d.id, !reminded); if (!reminded) await enablePush().catch(() => {}); })} />}
      <Text style={{ color: dim, fontSize: 14 }}>{note}</Text>{msg?.id === d.id && <Text accessibilityLiveRegion="polite" v="semi" style={{ color: color.gold }}>{msg.text}</Text>}</View>;
  })}</View>;
}
