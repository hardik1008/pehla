import { inr, pct, type Sharing } from "@cashvapas/shared";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Share, View } from "react-native";
import { api, WEB_URL } from "@/lib/api";
import { Fact, Screen, SignedIn, Waiting } from "@/lib/screen";
import { useSession } from "@/lib/session";
import { Button, color, font, Link, Text } from "@/lib/ui";
const n = (x: number, what: string) => `${x} ${what}${x === 1 ? "" : "s"}`;
export default function SharingScreen() { return <SignedIn title="Sharing rewards" why="Sign in to see your links and what they earned."><List /></SignedIn>; }
function List() {
  const { user } = useSession(), [d, setD] = useState<Sharing>(), [error, setError] = useState(""), load = useCallback(() => api.sharing().then((r) => { setD(r); setError(""); }, (e) => setError(e.message)), []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  return <Screen title="Sharing rewards" refresh={load}><Text>Send a friend your link to a startup. If they buy, you earn what that startup offers for sharing, once their return window closes. We never tell you who bought, or what.</Text>
    {error || !d ? <Waiting error={error} again={load} /> : d.startups.length ? <><View><Fact k="Visits" v={String(d.visits)} /><Fact k="Orders" v={String(d.orders)} /><Fact k="On its way" v={inr(d.pendingPaise)} /><Fact k="Earned" v={inr(d.earnedPaise)} /></View><Text v="h2">Your links</Text>
      {d.startups.map((s) => <View key={s.brand.slug} style={{ gap: 8, borderTopWidth: 1, borderColor: color.line, paddingTop: 10 }}><View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}><Link title={s.brand.name} onPress={() => router.push(`/b/${s.brand.slug}`)} /><Text style={{ fontFamily: font.bold }}>{inr(s.earnedPaise + s.pendingPaise)}</Text></View><Text v="soft">{n(s.visits, "visit")}, {n(s.orders, "order")}{s.undone > 0 ? `, ${s.undone} returned` : ""}. {s.open && s.sharerBps ? `Pays you ${pct(s.sharerBps)} now.` : "Not paying for sharing right now."}</Text>{s.open && !!s.sharerBps && <Button light title={`Share ${s.brand.name}`} onPress={() => { Share.share({ message: `${WEB_URL}/b/${s.brand.slug}?r=${user!.refCode}` }).catch(() => {}); }} />}</View>)}</>
      : <><Text>You haven’t shared anything yet. Startups you share show up here after someone opens your link.</Text><Button title="Find something to share" onPress={() => router.dismissTo("/")} /></>}</Screen>;
}
