import { TICKET_TOPICS, type Ticket } from "@cashvapas/shared";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { AppState, View } from "react-native";
import { api } from "@/lib/api";
import { Screen, SignedIn, Waiting } from "@/lib/screen";
import { Button, color, Input, Problem, Text } from "@/lib/ui";
const when = (s: string) => new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }), STATE = { open: "With our team", answered: "Answered", closed: "Closed" } as const;
export default function Support() { const { id } = useLocalSearchParams<{ id: string }>(); return <SignedIn title="Your message to us" why="Sign in to read our answer."><Talk key={id} id={id} /></SignedIn>; }
function Talk({ id }: { id: string }) {
  const [t, setT] = useState<Ticket>(), [lost, setLost] = useState(""), [error, setError] = useState(""), [body, setBody] = useState(""), [busy, setBusy] = useState(false), load = useCallback(() => api.ticket(id).then((r) => { setT(r); setLost(""); }, (e) => setLost(e.message)), [id]);
  useFocusEffect(useCallback(() => { load(); const k = setInterval(() => { if (AppState.currentState !== "background") load(); }, 20_000); return () => clearInterval(k); }, [load]));
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setError(""); try { await f(); await load(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  if (!t) return <Screen title="Your message to us"><Waiting error={lost} again={load} /></Screen>;
  return <Screen title="Your message to us" refresh={load}><Text v="soft">{TICKET_TOPICS.find((x) => x.id === t.topic)!.name}{t.about ? `. ${t.about}` : ""}. {STATE[t.status]}</Text>
    {t.messages!.map((m) => <View key={m.id} style={{ maxWidth: "88%", alignSelf: m.fromTeam ? "flex-start" : "flex-end", backgroundColor: m.fromTeam ? "#fff" : color.wash, borderWidth: 1, borderColor: m.fromTeam ? color.line : color.wash, borderRadius: 16, padding: 14, gap: 4 }}><Text v="semi">{m.fromTeam ? "Cashvapas" : "You"}</Text><Text selectable>{m.body || "This message was removed."}</Text><Text v="soft" style={{ fontSize: 14 }}>{when(m.at)}</Text></View>)}
    <Input label={t.status === "closed" ? "Write again to reopen this" : "Add to this"} multiline maxLength={2000} value={body} onChangeText={setBody} style={{ minHeight: 90, paddingTop: 12, textAlignVertical: "top" }} /><Problem>{error}</Problem><Button title="Send" busy={busy} disabled={body.trim().length < 5} onPress={() => run(async () => { await api.replyTicket(id, body.trim()); setBody(""); })} />{t.status !== "closed" && <Button light title="It’s sorted" disabled={busy} onPress={() => run(() => api.closeTicket(id))} />}</Screen>;
}
