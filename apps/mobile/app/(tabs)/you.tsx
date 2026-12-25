import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WEB_URL } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Button, color, Text } from "@/lib/ui";
export default function You() {
  const top = useSafeAreaInsets().top, { user, signOut } = useSession();
  return <ScrollView contentContainerStyle={{ paddingTop: top + 28, padding: 20, gap: 16 }}><Text v="h1">{user ? "You’re signed in" : "Hello"}</Text>
    {user ? <><Text>{user.email}</Text><Text v="soft">{user.isMember ? "Your campus email is verified, so you get campus rates." : "You get public rates. Sign in with a campus email for more."}</Text></> : <Button title="Sign in" onPress={() => router.push("/login")} />}
    <View style={{ backgroundColor: color.red, borderRadius: 20, padding: 20, gap: 12, marginTop: 8 }}><Text v="h2" style={{ color: "#fff" }}>Built something people should buy?</Text><Text style={{ color: "#fff" }}>List it for free and pay only when someone orders.</Text><Button light title="Open the founder studio" onPress={() => WebBrowser.openBrowserAsync(`${WEB_URL}/studio`)} /></View>
    {user && <Button light title="Sign out" onPress={signOut} />}</ScrollView>;
}
