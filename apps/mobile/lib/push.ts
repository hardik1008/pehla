import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { api } from "./api";
export type PushState = "off" | "on" | "blocked" | "unsupported";
const native = Platform.OS !== "web";
const projectId: string | undefined = Constants.easConfig?.projectId ?? process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
let token: string | null = null;
if (native) Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) });

async function register(): Promise<PushState> {
  if (Platform.OS === "android") await Notifications.setNotificationChannelAsync("default", { name: "Updates", importance: Notifications.AndroidImportance.HIGH, lightColor: "#ffc21a" });
  token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  await api.addDevice({ kind: "expo", token });
  return "on";
}
/** Never asks a question. Registers again if permission was already given, so a reinstall or new sign-in keeps working. */
export async function pushState(): Promise<PushState> {
  if (!native || !projectId) return "unsupported";
  const p = await Notifications.getPermissionsAsync();
  if (p.granted) return token ? "on" : register().catch((): PushState => "off");
  return p.canAskAgain ? "off" : "blocked";
}
export async function enablePush(): Promise<PushState> {
  if (!native || !projectId) return "unsupported";
  // Android 13 and later shows its question only once a channel exists.
  if (Platform.OS === "android") await Notifications.setNotificationChannelAsync("default", { name: "Updates", importance: Notifications.AndroidImportance.HIGH });
  const p = await Notifications.requestPermissionsAsync();
  return p.granted ? register() : p.canAskAgain ? "off" : "blocked";
}
/** Call before signing out, while the session still works. */
export async function forgetDevice() { if (token) { await api.removeDevice(token).catch(() => {}); token = null; } }
/** Calls back with the page to open, for taps while running and the tap that launched the app. */
export function onNotificationTap(open: (href: string) => void) {
  if (!native) return () => {};
  const handle = (r: Notifications.NotificationResponse | null) => { const h = r?.notification.request.content.data?.href; if (typeof h === "string" && /^\/(?!\/)/.test(h)) open(h); };
  const last = Notifications.getLastNotificationResponse();
  if (last) { handle(last); Notifications.clearLastNotificationResponse(); }
  const sub = Notifications.addNotificationResponseReceivedListener(handle);
  return () => sub.remove();
}
