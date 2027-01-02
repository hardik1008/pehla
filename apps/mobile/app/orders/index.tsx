import { inr, orderLine, type MyOrder } from "@cashvapas/shared";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { api } from "@/lib/api";
import { Screen, SignedIn, Waiting } from "@/lib/screen";
import { Button, color, font, Text } from "@/lib/ui";
const day = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short" }), HOW = { website: "On their website", store: "At a big store", chat: "In a chat", stall: "Scanned at a stall", assisted: "Started by the seller" } as const;
export default function Orders() { return <SignedIn title="Your orders" why="Sign in to see what you bought."><List /></SignedIn>; }
/** Every purchase, whichever way it was made. */
function List() {
  const [list, setList] = useState<MyOrder[]>(), [next, setNext] = useState<number | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const load = useCallback(async (page = 0) => { try { const r = await api.myOrders(page); setList((l) => page ? [...(l ?? []), ...r.orders.filter((o) => !l?.some((x) => x.id === o.id))] : r.orders); setNext(r.next); setError(""); } catch (e) { setError((e as Error).message); } }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  return <Screen title="Your orders" refresh={() => load()}><Button light title="Scan a code" onPress={() => router.push("/scan")} />{!list ? <Waiting error={error} again={() => load()} /> : list.length ? <View>{!!error && <Waiting error={error} again={() => load()} />}{list.map((o) => { const at = orderLine(o); return <Pressable key={o.id} accessibilityRole="link" onPress={() => o.stallId ? router.push(`/orders/${o.stallId}`) : router.dismissTo("/wallet")} style={{ flexDirection: "row", gap: 12, paddingVertical: 14, borderTopWidth: 1, borderColor: color.line }}><View style={{ flex: 1 }}><Text v="semi">{o.brandName}</Text><Text v="soft">{HOW[o.channel]}, {day(o.at)}</Text></View><View style={{ maxWidth: "50%", alignItems: "flex-end" }}><Text style={{ fontFamily: font.bold }}>{inr(o.amountPaise)}</Text><Text v="soft" style={{ textAlign: "right", color: at.tone === "good" ? color.good : color.soft }}>{at.line}</Text></View></Pressable>; })}{next !== null && <Button light title="Show older orders" busy={busy} onPress={async () => { setBusy(true); await load(next); setBusy(false); }} />}</View>
    : <Text>You haven’t ordered anything yet. What you buy through an offer, a chat or a stall’s QR code shows up here.</Text>}</Screen>;
}
