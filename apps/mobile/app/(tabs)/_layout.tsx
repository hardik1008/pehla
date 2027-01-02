import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { color, font } from "@/lib/ui";
const icon = (d: string) => ({ color: c }: { color: any }) => <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d={d} /></Svg>;
export default function TabsLayout() {
  const { bottom } = useSafeAreaInsets();
  return <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: "#fff" }, tabBarActiveTintColor: color.redText, tabBarInactiveTintColor: color.soft, tabBarLabelStyle: { fontFamily: font.semi, fontSize: 12, lineHeight: 16 }, tabBarStyle: { height: 64 + bottom, paddingBottom: bottom + 6, paddingTop: 4, borderTopColor: color.line } }}>
    <Tabs.Screen name="index" options={{ title: "Discover", tabBarIcon: icon("M4 9l1-5h14l1 5M5 11v9h14v-9M4 9a2.6 2.6 0 0 0 5.3 0a2.7 2.7 0 0 0 5.4 0a2.6 2.6 0 0 0 5.3 0M10 20v-5h4v5") }} />
    <Tabs.Screen name="backed" options={{ title: "Backed", tabBarIcon: icon("M12 20.300S3.500 15.400 3.500 9.200C3.500 6.500 5.600 4.500 8 4.500c1.700 0 3.200.9 4 2.400.8-1.500 2.300-2.400 4-2.400 2.400 0 4.500 2 4.500 4.700 0 6.200-8.500 11.100-8.500 11.100z") }} />
    <Tabs.Screen name="wallet" options={{ title: "Wallet", tabBarIcon: icon("M4 7h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h12M16 13h.01") }} />
    <Tabs.Screen name="you" options={{ title: "Profile", tabBarIcon: icon("M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6") }} /></Tabs>;
}
