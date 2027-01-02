import { back, CATEGORIES, type Offer } from "@cashvapas/shared";
import { router } from "expo-router";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl, ScrollView, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/lib/api";
import { Drops } from "@/lib/drops";
import { Save } from "@/lib/saved";
import { Button, color, font, Photo, Link, Problem, Star, tap, Text } from "@/lib/ui";
const Card = memo(({ offer: o, width, sponsored }: { offer: Offer; width: number; sponsored?: boolean }) => <View style={{ width, marginBottom: 26 }}><Pressable accessibilityRole="link" accessibilityLabel={`${sponsored ? "Sponsored. " : ""}${o.brand.name}. ${o.brand.tagline}. ${back(o.publicBps, o.brand.reward)}${o.brand.rating ? `. Rated ${o.brand.rating}` : ""}`} onPress={() => { tap(); router.push(`/b/${o.brand.slug}`); }} style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
    <Photo brand={o.brand} /><View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 9 }}><Text v="semi" numberOfLines={1} style={{ flex: 1, fontSize: 18 }}>{o.brand.name}</Text>{!!o.brand.rating && <><Star size={14} /><Text v="semi" style={{ fontSize: 15 }}>{o.brand.rating}</Text></>}</View>
    <Text v="soft" numberOfLines={2} style={{ fontSize: 15, lineHeight: 20 }}>{o.brand.tagline}</Text><Text style={{ color: color.redText, fontFamily: font.bold, marginTop: 4 }}>{back(o.publicBps, o.brand.reward)}</Text></Pressable>
  {sponsored && <View pointerEvents="none" style={{ position: "absolute", top: 8, left: 8, backgroundColor: "#1a1312", borderRadius: 7, paddingHorizontal: 9, paddingTop: 5, paddingBottom: 3 }}><Text v="semi" style={{ color: "#fff", fontSize: 13, lineHeight: 17 }}>Sponsored</Text></View>}
  <View style={{ position: "absolute", top: 8, right: 8 }}><Save slug={o.brand.slug} name={o.brand.name} /></View></View>);
const SORTS = [["popular", "Popular"], ["new", "Newest"], ["rate", "Highest cashback"]] as const;
const BIG = "big-stores";
export default function Discover() {
  const top = useSafeAreaInsets().top, { width } = useWindowDimensions(), cols = width > 700 ? 4 : 2, w = (width - 32 - 14 * (cols - 1)) / cols;
  const [q, setQ] = useState(""), [category, setCategory] = useState<string>(), [sort, setSort] = useState<string>("popular"), [items, setItems] = useState<Offer[]>(), [paid, setPaid] = useState<Offer[]>([]), [next, setNext] = useState<string | null>(null), [error, setError] = useState(""), [refreshing, setRefreshing] = useState(false);
  const [deals, setDeals] = useState(false);
  useEffect(() => { api.deals().then((r) => setDeals(r.deals.length > 0), () => {}); }, []);
  // Searching looks everywhere. Otherwise big stores have a tab of their own.
  const only = category === BIG ? { kind: "partner" as const } : { category, kind: q.trim() ? undefined : "startup" as const };
  const turn = useRef(0), loadingMore = useRef(false);
  const load = useCallback(async () => {
    const t = ++turn.current; setError("");
    // Only the latest search may update the screen; slower, older answers are dropped.
    try { const p = await api.offers({ q: q.trim(), ...only, sort }); if (t === turn.current) { setItems(p.items); setPaid(p.sponsored ?? []); setNext(p.next); } } catch (e) { if (t === turn.current) setError((e as Error).message); }
  }, [q, category, sort]);
  useEffect(() => { const id = setTimeout(load, q ? 250 : 0); return () => clearTimeout(id); }, [load, q]);
  async function more() {
    if (!next || loadingMore.current) return;
    loadingMore.current = true; const t = turn.current;
    try { const p = await api.offers({ q: q.trim(), ...only, sort, cursor: next }); if (t === turn.current) { setItems((i = []) => [...i, ...p.items.filter((n) => !i.some((o) => o.id === n.id))]); setNext(p.next); } } catch { /* scrolling again retries */ } finally { loadingMore.current = false; }
  }
  const chips = (list: readonly { id?: string; name: string }[], value: string | undefined, set: (v?: string) => void) => <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 22, paddingHorizontal: 16 }}>
    {list.map((c) => { const on = c.id === value; return <Pressable key={c.name} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { tap(); set(c.id); }} style={{ minHeight: 46, justifyContent: "center", borderBottomWidth: 2.5, borderColor: on ? color.ink : "transparent" }}><Text v="semi" style={{ color: on ? color.ink : color.soft }}>{c.name}</Text></Pressable>; })}</ScrollView>;
  const search = <TextInput accessibilityLabel="Search startups" placeholder="Search chai, tees, notes…" placeholderTextColor={color.soft} value={q} onChangeText={setQ} returnKeyType="search" autoCorrect={false} clearButtonMode="while-editing" style={{ backgroundColor: "#fff", minHeight: 52, borderRadius: 12, paddingHorizontal: 16, fontFamily: font.body, fontSize: 17, color: color.ink }} />;
  const head = <View style={{ marginHorizontal: -16, marginBottom: 18 }}><View style={{ backgroundColor: "#d92f1c", paddingTop: top + 20, gap: 14 }}><Image accessible={false} source={require("../../assets/hero.jpg")} resizeMode="cover" style={{ position: "absolute", left: 0, bottom: 0, width, height: width * 0.683 }} /><View style={{ paddingHorizontal: 16, paddingBottom: width * 0.5, gap: 14 }}>
      <Text v="h1" style={{ color: "#fff", fontSize: 47, lineHeight: 47, letterSpacing: -1.4 }}>Be their first customer</Text>{search}</View></View>
    {!q && !category && <View style={{ paddingHorizontal: 16, paddingVertical: 16, gap: 10 }}><View style={{ flexDirection: "row", gap: 10 }}><View style={{ flex: 1 }}><Button light title="Things to buy" onPress={() => router.push("/products")} /></View><View style={{ flex: 1 }}><Button light title="Scan at a stall" onPress={() => router.push("/scan")} /></View></View>{deals && <Link title="Deals from other shops" onPress={() => router.push("/deals")} />}</View>}{!q && !category && <Drops />}
    <View style={{ paddingTop: 10 }}>{chips([{ name: "Everything" }, { id: BIG, name: "Big stores" }, ...CATEGORIES], category, setCategory)}{chips(SORTS.map(([id, name]) => ({ id, name })), sort, (v) => setSort(v!))}</View></View>;
  return <FlatList key={cols} data={[...(items?.length ? paid : []), ...(items ?? []).filter((o) => !paid.some((p) => p.id === o.id))]} numColumns={cols} keyExtractor={(o) => o.id} renderItem={({ item }) => <Card offer={item} width={w} sponsored={paid.some((p) => p.id === item.id)} />} columnWrapperStyle={{ gap: 14 }} contentContainerStyle={{ paddingHorizontal: 16 }} ListHeaderComponent={head} keyboardShouldPersistTaps="handled"
    onEndReached={more} onEndReachedThreshold={0.6} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
    ListEmptyComponent={error ? <View style={{ gap: 14 }}><Problem>{error}</Problem><Button title="Try again" onPress={load} /></View> : items ? <Text>Nothing here yet. Try another category or search.</Text> : <ActivityIndicator color={color.red} />} />;
}
