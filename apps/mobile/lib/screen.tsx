import { router } from "expo-router";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useState } from "react";
import { useSession } from "./session";
import { Button, color, Problem, tap, Text } from "./ui";
/** A page under the tabs: its title, and pulling down to look again. */
export function Screen({ title, children, refresh }: { title?: string; children: React.ReactNode; refresh?: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  return <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 20, paddingBottom: 56, gap: 14, width: "100%", maxWidth: 680, alignSelf: "center" }} refreshControl={refresh && <RefreshControl refreshing={busy} onRefresh={async () => { setBusy(true); await refresh(); setBusy(false); }} />}>{!!title && <Text v="h1">{title}</Text>}{children}</ScrollView>;
}
export const Waiting = ({ error, again }: { error?: string; again: () => void }) => error ? <View style={{ gap: 14 }}><Problem>{error}</Problem><Button title="Try again" onPress={again} /></View> : <ActivityIndicator accessibilityLabel="Loading" color={color.red} />;
/** For pages that only make sense signed in. */
export function SignedIn({ title, why, children }: { title: string; why: string; children: React.ReactNode }) {
  const { user } = useSession();
  return user === undefined ? <Screen title={title}><Waiting again={() => {}} /></Screen> : user ? <>{children}</> : <Screen title={title}><Text>{why}</Text><Button title="Sign in" onPress={() => router.push("/login")} /></Screen>;
}
export const Fact = ({ k, v }: { k: string; v: string }) => <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 16, paddingVertical: 11, borderTopWidth: 1, borderColor: color.line }}><Text v="soft">{k}</Text><Text v="semi" style={{ flexShrink: 1, textAlign: "right" }}>{v}</Text></View>;
/** A choice of a few, side by side. */
export const Pick = <T extends string>({ of, value, set, label }: { of: readonly (readonly [T, string])[]; value: T; set: (v: T) => void; label: string }) => <View accessibilityLabel={label} style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{of.map(([id, name]) => <Chip key={id} on={id === value} name={name} press={() => set(id)} />)}</View>;
const Chip = ({ on, name, press }: { on: boolean; name: string; press: () => void }) => <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { tap(); press(); }} style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: 22, justifyContent: "center", backgroundColor: on ? color.ink : color.wash }}><Text v="semi" style={{ fontSize: 16, color: on ? "#fff" : color.ink }}>{name}</Text></Pressable>;
