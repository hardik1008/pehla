import { PUSH_TOPICS, type PushSettings } from "@cashvapas/shared";
import { useEffect, useState } from "react";
import { AppState, Linking, Switch, View } from "react-native";
import { api } from "./api";
import { enablePush, pushState, type PushState } from "./push";
import { Button, color, Problem, Text } from "./ui";
export function PushCard() {
  const [state, setState] = useState<PushState>(), [s, setS] = useState<PushSettings>(), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => {
    const look = () => { pushState().then(setState, () => setState("off")); };
    look(); api.push().then(setS, () => {});
    const sub = AppState.addEventListener("change", (a) => { if (a === "active") look(); }); // back from Settings
    return () => sub.remove();
  }, []);
  if (!state || !s) return null;
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setMsg(""); try { await f(); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); } };
  return <View style={{ backgroundColor: color.wash, borderRadius: 20, padding: 18, gap: 12 }}><Text v="h2">{state === "on" ? "Notifications are on" : "Hear it first"}</Text>
    {state === "off" && <><Text>Get a notification when cashback unlocks, a withdrawal is paid or a drop is about to start.</Text><Button title="Turn on notifications" busy={busy} onPress={() => run(async () => setState(await enablePush()))} /></>}
    {state === "blocked" && <><Text>Notifications are off for Cashvapas in your phone’s settings.</Text><Button title="Open settings" onPress={() => Linking.openSettings()} /></>}
    {state === "unsupported" && <Text>This version of the app can’t show notifications. We’ll still email you the important ones.</Text>}
    {state === "on" && <><Text v="soft">Everything except drops and failed withdrawals waits until 8am if it happens at night.</Text>
      {PUSH_TOPICS.map((t) => { const on = !s.muted.includes(t.id); return <View key={t.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 }}><View style={{ flex: 1 }}><Text v="semi">{t.name}</Text><Text v="soft">{t.about}</Text></View>
        <Switch accessibilityLabel={t.name} value={on} trackColor={{ true: color.good, false: color.line }} onValueChange={(v) => { const was = s; setS({ ...s, muted: v ? s.muted.filter((m) => m !== t.id) : [...s.muted, t.id] }); run(() => api.setPushTopic(t.id, v).catch((e) => { setS(was); throw e; })); }} /></View>; })}
      <Button title="Send a test" busy={busy} onPress={() => run(async () => { await api.testPush(); setMsg("Sent. It should arrive in a few seconds."); })} /></>}
    <Problem>{msg}</Problem></View>;
}
