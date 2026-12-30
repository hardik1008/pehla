import { back, inr, type Deal } from "@cashvapas/shared";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, View } from "react-native";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Button, color, font, Link, Problem, Text } from "@/lib/ui";
/** Deals at other shops, picked by the team. */
export default function Deals() {
  const [items, setItems] = useState<Deal[]>(), [error, setError] = useState(""), [refreshing, setRefreshing] = useState(false);
  const { who } = useSession(), [busy, setBusy] = useState("");
  // A deal at one of our stores is counted, so the link has to be made for this person.
  const open = async (d: Deal) => {
    const s = d.store?.tracked ? d.store : null; if (!s) return WebBrowser.openBrowserAsync(d.url);
    setBusy(d.id); setError("");
    try { if (s.reward !== "none" && !(await who())) return router.push("/login"); await WebBrowser.openBrowserAsync((await api.visitDeal(d.id)).url); } catch (e) { setError((e as Error).message); } finally { setBusy(""); }
  };
  const load = useCallback(() => api.deals().then((r) => { setItems(r.deals); setError(""); }, (e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  return <FlatList data={items ?? []} keyExtractor={(d) => d.id} refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} contentContainerStyle={{ padding: 20, gap: 14 }}
    ListHeaderComponent={<View style={{ gap: 10, marginBottom: 8 }}><Text v="h1">Deals from other shops</Text><Text v="soft">Picked by our team. Prices are set by each shop and can change at any time, so check before you pay.{items?.some((d) => d.store?.tracked) ? " We may earn a commission when you buy." : ""}</Text>{!!items?.length && <Problem>{error}</Problem>}</View>}
    ListEmptyComponent={error ? <View style={{ gap: 14 }}><Problem>{error}</Problem><Button title="Try again" onPress={load} /></View> : items ? <Text>No deals right now.</Text> : <ActivityIndicator color={color.red} />}
    renderItem={({ item: d }) => <View style={{ borderWidth: 1, borderColor: color.line, borderRadius: 16, padding: 18, gap: 8 }}><Text v="semi" style={{ fontSize: 18 }}>{d.title}</Text>
      {!!d.pricePaise && <Text style={{ fontFamily: font.bold, fontSize: 26, lineHeight: 32 }}>{inr(d.pricePaise)}{!!d.wasPaise && "  "}{!!d.wasPaise && <Text v="soft" accessibilityLabel={`, before ${inr(d.wasPaise)}`} style={{ textDecorationLine: "line-through" }}>{inr(d.wasPaise)}</Text>}</Text>}
      {!!d.code && <Text selectable>Use code {d.code}</Text>}<Button title={d.store?.tracked && d.store.reward !== "none" ? `Get ${back(d.store.bps, d.store.reward)} at ${d.store.name}` : `See it on ${d.host}`} busy={busy === d.id} onPress={() => open(d)} />
      <Text v="soft" style={{ fontSize: 15 }}>{d.channel ? `From ${d.channel} on Telegram. ` : ""}{!d.store || (d.store.tracked && d.store.reward === "none") ? "No cashback on this one." : d.store.tracked ? "We earn a commission and share it with you." : ""}</Text>{d.store && !d.store.tracked && <Link title={`For ${d.store.reward === "points" ? "points" : "cashback"}, go through ${d.store.name}`} onPress={() => router.push(`/b/${d.store!.slug}`)} />}</View>} />;
}
