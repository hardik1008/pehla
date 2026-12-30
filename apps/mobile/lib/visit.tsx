import type { Visit } from "@cashvapas/shared";
import * as Clipboard from "expo-clipboard";
import * as WebBrowser from "expo-web-browser";
import { createContext, useCallback, useContext, useState } from "react";
import { Linking, Modal, View } from "react-native";
import { Button, color, font, Text } from "./ui";
const C = createContext<(name: string, v: Visit) => Promise<unknown>>(async () => {});
/** Takes a shopper to the store. Shops that sell in chats show a code to hand over first. */
export const useVisit = () => useContext(C);
export function VisitProvider({ children }: { children: React.ReactNode }) {
  const [at, setAt] = useState<{ name: string; url: string; code: string }>(), [copied, setCopied] = useState(false), chat = at?.url.startsWith("https://wa.me/") ? "WhatsApp" : "Instagram";
  const go = useCallback(async (name: string, v: Visit) => { if (!v.code) return WebBrowser.openBrowserAsync(v.url); setCopied(false); setAt({ name, url: v.url, code: v.code }); }, []);
  return <C value={go}>{children}<Modal visible={!!at} transparent animationType="slide" onRequestClose={() => setAt(undefined)}>{at && <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(26,19,18,0.55)" }}><View accessibilityViewIsModal style={{ backgroundColor: "#fff", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 40, gap: 14 }}>
    <Text v="h2">Give them this code</Text><Text selectable style={{ fontFamily: font.display, fontSize: 44, lineHeight: 52, letterSpacing: 3, color: color.redText }}>{at.code}</Text><Text>{at.name} sells on {chat}. Send them your code when you order. After you pay, open your wallet and tell us the amount, so your cashback doesn’t depend on them remembering.</Text>
    <Button title={`Open ${chat}`} onPress={() => { Linking.openURL(at.url).catch(() => {}); setAt(undefined); }} /><Button light title={copied ? "Copied" : "Copy code"} onPress={() => Clipboard.setStringAsync(at.code).then(() => setCopied(true), () => {})} /><Button light title="Stay here" onPress={() => setAt(undefined)} /></View></View>}</Modal></C>;
}
