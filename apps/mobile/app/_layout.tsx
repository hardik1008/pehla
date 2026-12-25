import { BagelFatOne_400Regular } from "@expo-google-fonts/bagel-fat-one";
import { Figtree_400Regular, Figtree_600SemiBold, Figtree_800ExtraBold } from "@expo-google-fonts/figtree";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { SessionProvider } from "@/lib/session";
import { color, font } from "@/lib/ui";
SplashScreen.preventAutoHideAsync().catch(() => {});
export default function Root() {
  const [ready, failed] = useFonts({ BagelFatOne_400Regular, Figtree_400Regular, Figtree_600SemiBold, Figtree_800ExtraBold });
  useEffect(() => { if (ready || failed) SplashScreen.hideAsync().catch(() => {}); }, [ready, failed]);
  if (!ready && !failed) return null;
  return <SessionProvider><StatusBar style="dark" /><Stack screenOptions={{ headerTintColor: color.ink, headerTitleStyle: { fontFamily: font.semi }, headerShadowVisible: false, contentStyle: { backgroundColor: "#fff" }, headerBackButtonDisplayMode: "minimal" }}>
    <Stack.Screen name="(tabs)" options={{ headerShown: false }} /><Stack.Screen name="b/[slug]" options={{ title: "" }} /><Stack.Screen name="login" options={{ presentation: "modal", title: "Sign in" }} /></Stack></SessionProvider>;
}
