import { BagelFatOne_400Regular } from "@expo-google-fonts/bagel-fat-one";
import { Figtree_400Regular, Figtree_600SemiBold, Figtree_800ExtraBold } from "@expo-google-fonts/figtree";
import { useFonts } from "expo-font";
import { router, Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import * as WebBrowser from "expo-web-browser";
import { WEB_URL } from "@/lib/api";
import { ConfirmProvider } from "@/lib/confirm";
import { onNotificationTap } from "@/lib/push";
import { SessionProvider } from "@/lib/session";
import { color, font } from "@/lib/ui";
SplashScreen.preventAutoHideAsync().catch(() => {});
export default function Root() {
  const [ready, failed] = useFonts({ BagelFatOne_400Regular, Figtree_400Regular, Figtree_600SemiBold, Figtree_800ExtraBold });
  useEffect(() => { if (ready || failed) SplashScreen.hideAsync().catch(() => {}); }, [ready, failed]);
  const shown = ready || !!failed;
  // Wait for the first screen, or there is nowhere to navigate yet.
  useEffect(() => shown ? onNotificationTap((href) => { if (href.startsWith("/studio")) WebBrowser.openBrowserAsync(WEB_URL + href); else router.push((href === "/updates" || href === "/account" ? "/you" : href) as any); }) : undefined, [shown]);
  if (!shown) return null;
  return <SessionProvider><ConfirmProvider><StatusBar style="dark" /><Stack screenOptions={{ headerTintColor: color.ink, headerTitleStyle: { fontFamily: font.semi }, headerShadowVisible: false, contentStyle: { backgroundColor: "#fff" }, headerBackButtonDisplayMode: "minimal" }}>
    <Stack.Screen name="(tabs)" options={{ headerShown: false }} /><Stack.Screen name="b/[slug]" options={{ title: "" }} /><Stack.Screen name="login" options={{ presentation: "modal", title: "Sign in" }} /></Stack></ConfirmProvider></SessionProvider>;
}
