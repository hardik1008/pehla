import type { Notifications } from "@cashvapas/shared";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { api } from "@/lib/api";
import { open } from "@/lib/links";
import { PushCard } from "@/lib/push-card";
import { Pick, Screen, SignedIn, Waiting } from "@/lib/screen";
import { color, Text } from "@/lib/ui";
const TOPICS = [["", "All"], ["cashback", "Cashback"], ["payouts", "Withdrawals"], ["drops", "Drops"], ["other", "Everything else"]] as const;
type Topic = (typeof TOPICS)[number][0];
export default function Updates() { return <SignedIn title="Updates" why="Sign in to see news about your orders."><List /></SignedIn>; }
function List() {
  const [n, setN] = useState<Notifications>(), [error, setError] = useState(""), [topic, setTopic] = useState<Topic>("");
  const load = useCallback(() => api.notifications().then((r) => { setN(r); setError(""); if (r.unread) api.readNotifications().catch(() => {}); }, (e) => setError(e.message)), []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const of = (i: Notifications["items"][number]): Topic => i.topic === "selling" ? "other" : i.topic, all = n?.items ?? [], has = TOPICS.filter(([id]) => !id || all.some((i) => of(i) === id)), list = all.filter((i) => !topic || of(i) === topic), today = new Date().toDateString(), isToday = (s: string) => new Date(s).toDateString() === today;
  return <Screen title="Updates" refresh={load}><PushCard />{error || !n ? <Waiting error={error} again={load} /> : !all.length ? <Text>News about your orders, cashback and withdrawals shows up here.</Text> : <>{has.length > 2 && <Pick label="Show" of={has} value={topic} set={setTopic} />}
    {([["Today", list.filter((i) => isToday(i.createdAt))], ["Earlier", list.filter((i) => !isToday(i.createdAt))]] as const).map(([name, rows]) => rows.length > 0 && <View key={name}><Text v="h2" style={{ marginBottom: 8 }}>{name}</Text>{rows.map((i) => <Pressable key={i.id} accessibilityRole="link" onPress={() => open(i.href)} style={{ paddingVertical: 12, borderTopWidth: 1, borderColor: color.line, flexDirection: "row", gap: 10 }}><View style={{ flex: 1 }}><Text v="semi">{i.title}</Text><Text v="soft">{i.body}</Text></View><View style={{ alignItems: "flex-end", gap: 6 }}><Text v="soft" style={{ fontSize: 14 }}>{new Date(i.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</Text>{i.unread && <View accessibilityLabel="New" style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color.red }} />}</View></Pressable>)}</View>)}</>}</Screen>;
}
