import type { Profile } from "@cashvapas/shared";
import { router, useFocusEffect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, WEB_URL } from "@/lib/api";
import { Identity } from "@/lib/identity";
import { useSession } from "@/lib/session";
import { Button, color, Link, Problem, Row, Text } from "@/lib/ui";
export default function You() {
  const top = useSafeAreaInsets().top, { user, signOut } = useSession(), [p, setP] = useState<Profile>(), [unread, setUnread] = useState(0), [error, setError] = useState("");
  useFocusEffect(useCallback(() => { if (!user) return setP(undefined); api.profile().then((r) => { setP(r); setError(""); }, (e) => setError(e.message)); api.notifications().then((r) => setUnread(r.unread), () => {}); }, [user]));
  const rows: [string, string, string][] = [["/orders", "Your orders", p?.waiting ? `${p.waiting} waiting for a seller` : "Everything you bought, and where it stands"], ["/sharing", "Sharing rewards", "Your links, and what they earned"], ["/updates", "Updates", unread ? `${unread} new` : "News about your orders, and what to tell you"], ["/support", "Help", p?.answered ? `${p.answered} ${p.answered === 1 ? "answer" : "answers"} from our team` : p?.tickets ? `${p.tickets} with our team` : "Answers, or write to our team"]];
  return <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ paddingTop: top + 28, padding: 20, gap: 16 }}><Text v="h1">{user ? "Profile" : "Hello"}</Text>
    {user ? <><Text>{[user.phone && `+91 ${user.phone.slice(3)}`, user.email].filter(Boolean).join("\n")}</Text><Text v="soft">{p?.campus ? `${p.campus}, so you get the campus rates.` : user.isMember ? "Your campus email is verified, so you get campus rates." : "You get public rates. Campus emails get more. We only use a campus email to check your campus, and startups never see it."}{p ? ` Here since ${new Date(p.since).toLocaleDateString("en-IN", { month: "long", year: "numeric" })}.` : ""}</Text><Problem>{error}</Problem></> : <><Text>Sign in to earn cashback and keep track of your orders.</Text><Button title="Sign in" onPress={() => router.push("/login")} /></>}
    {user ? <View>{rows.map(([to, name, about]) => <Row key={to} title={name} sub={about} onPress={() => router.push(to as any)}><Text v="soft" accessible={false}>›</Text></Row>)}</View> : <Button light title="Help" onPress={() => router.push("/support")} />}
    {user && <><Text v="h2" style={{ marginTop: 6 }}>Account settings</Text><Identity key={`i${user.id}`} /></>}
    <View style={{ backgroundColor: color.night, borderRadius: 16, padding: 20, gap: 12, marginTop: 8 }}><Text v="h2" style={{ color: color.cream }}>Built something people should buy?</Text><Text style={{ color: color.dim }}>List it for free and pay only when someone orders.</Text><Button light title="Open Cashvapas Business" onPress={() => WebBrowser.openBrowserAsync(`${WEB_URL}/studio`)} /></View>
    {user && <><Button light title="Sign out" onPress={signOut} /><Link title="Delete your account" onPress={() => router.push("/delete-account")} /></>}</ScrollView>;
}
