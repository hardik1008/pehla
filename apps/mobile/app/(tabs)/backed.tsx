import { back, type Backed } from "@cashvapas/shared";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/lib/api";
import { Save, useSaved } from "@/lib/saved";
import { useSession } from "@/lib/session";
import { Button, color, font, Input, Matchbox, Photo, Problem, Star, tap, Text } from "@/lib/ui";
export default function BackedScreen() {
  const top = useSafeAreaInsets().top, { width } = useWindowDimensions(), w = Math.min((width - 40 - 16) / 2, 240), { user } = useSession(), { saved } = useSaved(), [d, setD] = useState<Backed>(), [error, setError] = useState("");
  const load = useCallback(() => api.backed().then((x) => { setD(x); setError(""); }, (e) => setError(e.message)), []);
  useFocusEffect(useCallback(() => { if (user) load(); else setD(undefined); }, [user, load]));
  const kept = d?.saved.filter((s) => saved.has(s.brand.slug)) ?? [];
  return <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ paddingTop: top + 24, padding: 20, gap: 16 }}><Text v="h1">Startups you backed</Text>
    {!user ? <><Text>Your first order from a startup gets you a numbered label. The lower the number, the earlier you were.</Text><Button title="Sign in" onPress={() => router.push("/login")} /></> : <><Problem>{error}</Problem>{!d ? !error && <ActivityIndicator color={color.red} /> : <>
      {d.backed.length ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16, rowGap: 28 }}>{d.backed.map((b) => <View key={b.brand.slug} style={{ width: w, gap: 8 }}><Pressable accessibilityRole="link" onPress={() => router.push(`/b/${b.brand.slug}`)}><Matchbox brand={b.brand} number={b.number} width={w} /></Pressable><Text v="soft" style={{ fontSize: 15 }}>{b.orders === 1 ? "One order" : `${b.orders} orders`} since {new Date(b.since).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}</Text><Rate slug={b.brand.slug} name={b.brand.name} first={b.review} done={load} /></View>)}</View> : <><Text>Your first order gets you a numbered label. The lower the number, the earlier you were.</Text><Button title="Find something to buy" onPress={() => router.push("/")} /></>}
      <Text v="h2" style={{ marginTop: 14 }}>Saved</Text>{kept.length ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16, rowGap: 24 }}>{kept.map(({ brand: b, publicBps }) => <View key={b.slug} style={{ width: w }}><Pressable accessibilityRole="link" onPress={() => router.push(`/b/${b.slug}`)}><Photo brand={b} /><Text v="semi" style={{ marginTop: 8 }}>{b.name}</Text><Text style={{ color: color.redText, fontFamily: font.bold }}>{publicBps ? back(publicBps, b.reward) : "No cashback right now"}</Text></Pressable><View style={{ position: "absolute", top: 8, right: 8 }}><Save slug={b.slug} name={b.name} /></View></View>)}</View> : <Text>Tap the heart on any startup to keep it here. We’ll tell you when it has a drop coming.</Text>}</>}</>}</ScrollView>;
}
function Rate({ slug, name, first, done }: { slug: string; name: string; first: { rating: number; body: string } | null; done: () => void }) {
  const [open, setOpen] = useState(false), [rating, setRating] = useState(first?.rating ?? 0), [body, setBody] = useState(first?.body ?? ""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const send = async () => { setBusy(true); setError(""); try { await api.review(slug, rating, body); setOpen(false); done(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  return <View style={{ gap: 10 }}><View style={{ flexDirection: "row" }}>{[1, 2, 3, 4, 5].map((n) => <Pressable key={n} accessibilityRole="button" accessibilityLabel={`${name}, ${n} out of 5`} accessibilityState={{ selected: n === rating }} onPress={() => { tap(); setRating(n); setOpen(true); }} style={{ flex: 1, height: 44, alignItems: "center", justifyContent: "center" }}><Star size={25} on={n <= rating} /></Pressable>)}</View>
    {open ? <><Input label="What was it like?" multiline maxLength={600} value={body} onChangeText={setBody} style={{ minHeight: 88, paddingTop: 12, textAlignVertical: "top" }} /><Problem>{error}</Problem><Button title="Post review" busy={busy} onPress={send} /><Text v="soft" style={{ fontSize: 15 }}>Shown with your customer number, never your name.</Text></> : !!first?.body && <Text>{first.body}</Text>}</View>;
}
