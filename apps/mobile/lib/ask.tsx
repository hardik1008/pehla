import { TICKET_TOPICS, type TicketTopic } from "@cashvapas/shared";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { api } from "./api";
import { Pick } from "./screen";
import { Button, color, Input, Link, Problem } from "./ui";
type About = { conversionId?: string; orderId?: string; payoutId?: string };
/** Writing to our team. `about` ties it to one order, so nobody has to explain which. */
export function AskUs({ topic, about }: { topic?: TicketTopic; about?: About }) {
  const [t, setT] = useState<TicketTopic>(topic ?? "order"), [body, setBody] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const send = async () => { setBusy(true); setError(""); try { const r = await api.askSupport({ topic: topic ?? t, body: body.trim(), ...about }); setBody(""); router.push(`/support/${r.id}`); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  return <View style={{ gap: 12 }}>{!topic && <Pick label="What is it about?" of={TICKET_TOPICS.map((x) => [x.id, x.name] as const)} value={t} set={setT} />}
    <Input label="What happened?" multiline maxLength={2000} value={body} onChangeText={setBody} style={{ minHeight: 110, paddingTop: 12, textAlignVertical: "top" }} /><Problem>{error}</Problem><Button title="Send to our team" busy={busy} disabled={body.trim().length < 5} onPress={send} /></View>;
}
/** Help beside the thing it's about. Nobody has to copy an order number. */
export function Ask({ topic, label = "Get help with this", ...about }: { topic: TicketTopic; label?: string } & About) {
  const [open, setOpen] = useState(false);
  return open ? <View style={{ gap: 6, backgroundColor: color.wash, borderRadius: 16, padding: 16, marginBottom: 14 }}><AskUs topic={topic} about={about} /><Link title="Never mind" onPress={() => setOpen(false)} /></View> : <Link title={label} onPress={() => setOpen(true)} />;
}
