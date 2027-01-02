import type { Notifications } from "@cashvapas/shared";
import { useCallback, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, WEB_URL } from "@/lib/api";
import { Identity } from "@/lib/identity";
import { PushCard } from "@/lib/push-card";
import { useSession } from "@/lib/session";
import { Button, color, Link, Text } from "@/lib/ui";
export default function You() {
  const [n, setN] = useState<Notifications>();
  const top = useSafeAreaInsets().top, { user, signOut } = useSession();
  useFocusEffect(useCallback(() => { setN(undefined); if (user) api.notifications().then((r) => { setN(r); if (r.unread) api.readNotifications().catch(() => {}); }, () => {}); }, [user]));
  return <ScrollView contentContainerStyle={{ paddingTop: top + 28, padding: 20, gap: 16 }}><Text v="h1">{user ? "You’re signed in" : "Hello"}</Text>
    {user ? <><Text>{[user.phone && `+91 ${user.phone.slice(3)}`, user.email].filter(Boolean).join("\n")}</Text><Text v="soft">{user.isMember ? "Your campus email is verified, so you get campus rates." : "You get public rates. Campus emails get more."}</Text></> : <Button title="Sign in" onPress={() => router.push("/login")} />}
    {user && <PushCard key={user.id} />}{user && <Identity key={`i${user.id}`} />}
    {n && n.items.length > 0 && <View><Text v="h2" style={{ marginBottom: 8 }}>Updates</Text>{n.items.slice(0, 12).map((i) => <Pressable key={i.id} accessibilityRole="link" onPress={() => /^\/(studio|orders)/.test(i.href) ? WebBrowser.openBrowserAsync(WEB_URL + i.href) : i.href === "/account" ? undefined : router.push(i.href as any)} style={{ paddingVertical: 12, borderTopWidth: 1, borderColor: color.line, flexDirection: "row", gap: 10 }}><View style={{ flex: 1 }}><Text v="semi">{i.title}</Text><Text v="soft">{i.body}</Text></View>{i.unread && <View accessibilityLabel="New" style={{ width: 10, height: 10, borderRadius: 5, marginTop: 7, backgroundColor: color.red }} />}</Pressable>)}</View>}
    <View style={{ backgroundColor: color.night, borderRadius: 16, padding: 20, gap: 12, marginTop: 8 }}><Text v="h2" style={{ color: color.cream }}>Built something people should buy?</Text><Text style={{ color: color.dim }}>List it for free and pay only when someone orders.</Text><Button light title="Open the founder studio" onPress={() => WebBrowser.openBrowserAsync(`${WEB_URL}/studio`)} /></View>
    <Button light title="Help" onPress={() => WebBrowser.openBrowserAsync(`${WEB_URL}/help`)} />{user && <><Button light title="Sign out" onPress={signOut} /><Link title="Delete your account" onPress={() => router.push("/delete-account")} /></>}</ScrollView>;
}
