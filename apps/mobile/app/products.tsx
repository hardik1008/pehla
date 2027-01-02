import { CATEGORIES, type Product } from "@cashvapas/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { api } from "@/lib/api";
import { ProductCard } from "@/lib/product";
import { Pick, Waiting } from "@/lib/screen";
import { color, Input, tap, Text } from "@/lib/ui";
const KINDS = [["", "Everything"], ["product", "Products"], ["service", "Services"]] as const;
export default function Products() {
  const { width } = useWindowDimensions(), cols = width > 700 ? 4 : 2, w = (width - 40 - 14 * (cols - 1)) / cols;
  const [q, setQ] = useState(""), [category, setCategory] = useState(""), [kind, setKind] = useState<"" | "product" | "service">(""), [items, setItems] = useState<Product[]>(), [next, setNext] = useState<string | null>(null), [error, setError] = useState(""), [refreshing, setRefreshing] = useState(false), turn = useRef(0), loading = useRef(false);
  const load = useCallback(async (page?: string) => {
    const t = page ? turn.current : ++turn.current; if (page && loading.current) return; loading.current = true;
    try { const r = await api.products({ q: q.trim() || undefined, category: category || undefined, kind: kind || undefined, page }); if (t !== turn.current) return; setItems((i = []) => page ? [...i, ...r.items.filter((n) => !i.some((o) => o.id === n.id))] : r.items); setNext(r.next); setError(""); } catch (e) { if (t === turn.current && !page) setError((e as Error).message); } finally { loading.current = false; }
  }, [q, category, kind]);
  useEffect(() => { const k = setTimeout(load, q ? 250 : 0); return () => clearTimeout(k); }, [load, q]);
  return <FlatList key={cols} data={items ?? []} numColumns={cols} keyExtractor={(p) => p.id} renderItem={({ item }) => <ProductCard p={item} width={w} />} columnWrapperStyle={{ gap: 14 }} contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled" onEndReached={() => next && load(next)} onEndReachedThreshold={0.6} refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }}
    ListHeaderComponent={<View style={{ gap: 14, marginBottom: 18 }}><Text v="h1">Things to buy</Text><Input label="Search" placeholder="Notes, chai, tees…" value={q} onChangeText={setQ} returnKeyType="search" autoCorrect={false} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 22, paddingHorizontal: 20 }}>{[{ id: "", name: "Everything" }, ...CATEGORIES].map((c) => <Pressable key={c.id} accessibilityRole="button" accessibilityState={{ selected: c.id === category }} onPress={() => { tap(); setCategory(c.id); }} style={{ minHeight: 46, justifyContent: "center", borderBottomWidth: 2.5, borderColor: c.id === category ? color.ink : "transparent" }}><Text v="semi" style={{ color: c.id === category ? color.ink : color.soft }}>{c.name}</Text></Pressable>)}</ScrollView><Pick label="What kind?" of={KINDS} value={kind} set={setKind} /></View>}
    ListEmptyComponent={items && !error ? <Text>{q || category || kind ? "Nothing matches. Try another word or category." : "No startup has listed anything yet."}</Text> : <Waiting error={error} again={() => load()} />} />;
}
