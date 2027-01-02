import { AnekLatin_400Regular } from "@expo-google-fonts/anek-latin/400Regular";
import { AnekLatin_600SemiBold } from "@expo-google-fonts/anek-latin/600SemiBold";
import { AnekLatin_700Bold } from "@expo-google-fonts/anek-latin/700Bold";
import { AnekLatin_800ExtraBold } from "@expo-google-fonts/anek-latin/800ExtraBold";
import { useFonts } from "expo-font";
import { router, Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import * as WebBrowser from "expo-web-browser";
import { WEB_URL } from "@/lib/api";
import { ConfirmProvider } from "@/lib/confirm";
import { onNotificationTap } from "@/lib/push";
import { SavedProvider } from "@/lib/saved";
import { SessionProvider } from "@/lib/session";
import { VisitProvider } from "@/lib/visit";
import { color, font } from "@/lib/ui";
SplashScreen.preventAutoHideAsync().catch(() => {});
export default function Root() {
  const [ready, failed] = useFonts({ AnekLatin_400Regular, AnekLatin_600SemiBold, AnekLatin_700Bold, AnekLatin_800ExtraBold });
  useEffect(() => { if (ready || failed) SplashScreen.hideAsync().catch(() => {}); }, [ready, failed]);
  const shown = ready || !!failed;
  // Wait for the first screen, or there is nowhere to navigate yet.
  useEffect(() => shown ? onNotificationTap((href) => { if (/^\/(studio|orders)/.test(href)) WebBrowser.openBrowserAsync(WEB_URL + href); else router.push((href === "/updates" || href === "/account" ? "/you" : href) as any); }) : undefined, [shown]);
  if (!shown) return null;
  return <SessionProvider><ConfirmProvider><SavedProvider><VisitProvider><StatusBar style="dark" /><Stack screenOptions={{ headerTintColor: color.ink, headerTitleStyle: { fontFamily: font.semi }, headerShadowVisible: false, contentStyle: { backgroundColor: "#fff" }, headerBackButtonDisplayMode: "minimal" }}>
    <Stack.Screen name="(tabs)" options={{ headerShown: false }} /><Stack.Screen name="b/[slug]" options={{ title: "" }} /><Stack.Screen name="deals" options={{ title: "" }} /><Stack.Screen name="login" options={{ presentation: "modal", title: "Sign in" }} /><Stack.Screen name="delete-account" options={{ title: "" }} /></Stack></VisitProvider></SavedProvider></ConfirmProvider></SessionProvider>;
}
