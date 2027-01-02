import { AnekLatin_400Regular } from "@expo-google-fonts/anek-latin/400Regular";
import { AnekLatin_600SemiBold } from "@expo-google-fonts/anek-latin/600SemiBold";
import { AnekLatin_700Bold } from "@expo-google-fonts/anek-latin/700Bold";
import { AnekLatin_800ExtraBold } from "@expo-google-fonts/anek-latin/800ExtraBold";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { ConfirmProvider } from "@/lib/confirm";
import { open } from "@/lib/links";
import { onNotificationTap } from "@/lib/push";
import { SavedProvider } from "@/lib/saved";
import { SessionProvider } from "@/lib/session";
import { VisitProvider } from "@/lib/visit";
import { color, font } from "@/lib/ui";
SplashScreen.preventAutoHideAsync().catch(() => {});
/** A page opened from a link or a notification still has Discover behind it. */
export const unstable_settings = { initialRouteName: "(tabs)" };
export default function Root() {
  const [ready, failed] = useFonts({ AnekLatin_400Regular, AnekLatin_600SemiBold, AnekLatin_700Bold, AnekLatin_800ExtraBold });
  useEffect(() => { if (ready || failed) SplashScreen.hideAsync().catch(() => {}); }, [ready, failed]);
  const shown = ready || !!failed;
  // Wait for the first screen, or there is nowhere to navigate yet.
  useEffect(() => shown ? onNotificationTap(open) : undefined, [shown]);
  if (!shown) return null;
  return <SessionProvider><ConfirmProvider><SavedProvider><VisitProvider><StatusBar style="dark" /><Stack screenOptions={{ headerTintColor: color.ink, headerTitleStyle: { fontFamily: font.semi }, headerShadowVisible: false, contentStyle: { backgroundColor: "#fff" }, headerBackButtonDisplayMode: "minimal" }}>
    <Stack.Screen name="(tabs)" options={{ headerShown: false }} /><Stack.Screen name="b/[slug]" options={{ title: "" }} />{["deals", "products", "p/[id]", "scan", "at/[code]", "bill/[token]", "orders/index", "orders/[id]", "support/index", "support/[id]", "sharing", "updates"].map((n) => <Stack.Screen key={n} name={n} options={{ title: "" }} />)}<Stack.Screen name="login" options={{ presentation: "modal", title: "Sign in" }} /><Stack.Screen name="delete-account" options={{ title: "" }} /></Stack></VisitProvider></SavedProvider></ConfirmProvider></SessionProvider>;
}
