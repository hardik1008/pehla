import { CATEGORIES, pct, type Offer } from "@pehla/shared";
import { router } from "expo-router";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/lib/api";
import { Drops } from "@/lib/drops";
import { Button, color, font, Label, Problem, tap, Text } from "@/lib/ui";
const Card = memo(({ offer: o, width }: { offer: Offer; width: number }) => <Pressable accessibilityRole="link" accessibilityLabel={`${o.brand.name}. ${o.brand.tagline}. ${pct(o.publicBps)} back`} onPress={() => { tap(); router.push(`/b/${o.brand.slug}`); }} style={({ pressed }) => ({ width, marginBottom: 26, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
  <View style={{ borderRadius: 14, overflow: "hidden" }}><Label category={o.brand.category} index={o.brand.palette} /></View>
  <Text v="h2" numberOfLines={1} style={{ fontSize: 19, lineHeight: 24, marginTop: 10 }}>{o.brand.name}</Text><Text v="soft" numberOfLines={2} style={{ fontSize: 14, lineHeight: 19 }}>{o.brand.tagline}</Text>
  <Text style={{ color: color.redText, fontFamily: font.bold, marginTop: 5 }}>{pct(o.publicBps)} back</Text></Pressable>);
export default function Discover() {
  const top = useSafeAreaInsets().top, { width } = useWindowDimensions(), cols = width > 700 ? 4 : 2, w = (width - 32 - 14 * (cols - 1)) / cols;
  const [q, setQ] = useState(""), [category, setCategory] = useState<string>(), [items, setItems] = useState<Offer[]>(), [next, setNext] = useState<string | null>(null), [error, setError] = useState(""), [refreshing, setRefreshing] = useState(false);
  const turn = useRef(0), loadingMore = useRef(false);
  const load = useCallback(async () => {
    const t = ++turn.current; setError("");
    // Only the latest search may update the screen; slower, older answers are dropped.
    try { const p = await api.offers({ q: q.trim(), category }); if (t === turn.current) { setItems(p.items); setNext(p.next); } } catch (e) { if (t === turn.current) setError((e as Error).message); }
  }, [q, category]);
  useEffect(() => { const id = setTimeout(load, q ? 250 : 0); return () => clearTimeout(id); }, [load, q]);
  async function more() {
    if (!next || loadingMore.current) return;
    loadingMore.current = true; const t = turn.current;
    try { const p = await api.offers({ q: q.trim(), category, cursor: next }); if (t === turn.current) { setItems((i = []) => [...i, ...p.items.filter((n) => !i.some((o) => o.id === n.id))]); setNext(p.next); } } catch { /* scrolling again retries */ } finally { loadingMore.current = false; }
  }
  const head = <View style={{ marginHorizontal: -16, marginBottom: 20 }}><View style={{ backgroundColor: color.gold, paddingTop: top + 18, paddingHorizontal: 16, paddingBottom: 22, gap: 16 }}>
      <Text v="h1" style={{ fontSize: 42, lineHeight: 43 }}>Be their first customer</Text>
      <TextInput accessibilityLabel="Search startups" placeholder="Search chai, tees, notes…" placeholderTextColor={color.soft} value={q} onChangeText={setQ} returnKeyType="search" autoCorrect={false} clearButtonMode="while-editing" style={{ backgroundColor: "#fff", minHeight: 50, borderRadius: 12, paddingHorizontal: 16, fontFamily: font.body, fontSize: 16, color: color.ink }} /></View>
    {!q && !category && <Drops />}
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, padding: 16, paddingBottom: 0 }}>
      {[{ id: undefined, name: "All" }, ...CATEGORIES].map((c) => { const on = c.id === category; return <Pressable key={c.name} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { tap(); setCategory(c.id); }} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 16, borderRadius: 12, backgroundColor: on ? "#3b0d14" : color.wash }}><Text v="semi" style={{ color: on ? color.wash : color.ink }}>{c.name}</Text></Pressable>; })}</ScrollView></View>;
  return <FlatList key={cols} data={items ?? []} numColumns={cols} keyExtractor={(o) => o.id} renderItem={({ item }) => <Card offer={item} width={w} />} columnWrapperStyle={{ gap: 14 }} contentContainerStyle={{ paddingHorizontal: 16 }} ListHeaderComponent={head} keyboardShouldPersistTaps="handled"
    onEndReached={more} onEndReachedThreshold={0.6} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
    ListEmptyComponent={error ? <View style={{ gap: 14 }}><Problem>{error}</Problem><Button title="Try again" onPress={load} /></View> : items ? <Text>Nothing here yet. Try another category or search.</Text> : <ActivityIndicator color={color.red} />} />;
}
