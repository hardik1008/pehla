import { inr, standing, type MyPlaceOrder } from "@cashvapas/shared";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { api } from "@/lib/api";
import { Screen, SignedIn, Waiting } from "@/lib/screen";
import { Button, color, font, Text } from "@/lib/ui";
const day = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
export default function Orders() { return <SignedIn title="Stall orders" why="Sign in to see what you bought at a stall."><List /></SignedIn>; }
function List() {
  const [list, setList] = useState<MyPlaceOrder[]>(), [error, setError] = useState(""), load = useCallback(() => api.myPlaceOrders().then((r) => { setList(r.orders); setError(""); }, (e) => setError(e.message)), []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  return <Screen title="Stall orders" refresh={load}><Button light title="Scan a code" onPress={() => router.push("/scan")} />{error || !list ? <Waiting error={error} again={load} /> : list.length ? <View>{list.map((o) => { const at = standing(o); return <Pressable key={o.id} accessibilityRole="link" onPress={() => router.push(`/orders/${o.id}`)} style={{ flexDirection: "row", gap: 12, paddingVertical: 14, borderTopWidth: 1, borderColor: color.line }}><View style={{ flex: 1 }}><Text v="semi">{o.brandName}</Text><Text v="soft">{o.place}, {day(o.createdAt)}</Text></View><View style={{ maxWidth: "50%", alignItems: "flex-end" }}><Text style={{ fontFamily: font.bold }}>{inr(o.amountPaise)}</Text><Text v="soft" style={{ textAlign: "right", color: at.tone === "good" ? color.good : color.soft }}>{at.line}</Text></View></Pressable>; })}</View>
    : <Text>When you scan a startup’s QR code and enter your bill, the order shows up here.</Text>}</Screen>;
}
