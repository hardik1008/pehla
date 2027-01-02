import { TICKET_TOPICS, type Ticket } from "@cashvapas/shared";
import { router, useFocusEffect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useState } from "react";
import { View } from "react-native";
import { api, WEB_URL } from "@/lib/api";
import { AskUs } from "@/lib/ask";
import { Screen, Waiting } from "@/lib/screen";
import { useSession } from "@/lib/session";
import { Button, color, Row, Text } from "@/lib/ui";
const STATE = { open: "With our team", answered: "Answered", closed: "Closed" } as const;
export default function Help() {
  const { user } = useSession(), [list, setList] = useState<Ticket[]>(), [error, setError] = useState(""), load = useCallback(() => api.tickets().then((r) => { setList(r.tickets); setError(""); }, (e) => setError(e.message)), []);
  useFocusEffect(useCallback(() => { setList(undefined); if (user) load(); }, [user, load]));
  return <Screen title="Help"><Button light title="Read common answers" onPress={() => WebBrowser.openBrowserAsync(`${WEB_URL}/help`)} /><Text v="h2" style={{ marginTop: 8 }}>Write to our team</Text>
    {user ? <><AskUs />{error || !list ? <Waiting error={error} again={load} /> : list.length > 0 && <><Text v="h2" style={{ marginTop: 12 }}>Your messages</Text><View>{list.map((t) => <Row key={t.id} title={t.about ?? TICKET_TOPICS.find((x) => x.id === t.topic)!.name} sub={t.last} onPress={() => router.push(`/support/${t.id}`)}><Text v="soft" style={{ color: t.status === "answered" ? color.good : color.soft }}>{STATE[t.status]}</Text></Row>)}</View></>}</> : <><Text>Sign in first, so we can answer you and look at your order.</Text><Button title="Sign in" onPress={() => router.push("/login")} /></>}</Screen>;
}
