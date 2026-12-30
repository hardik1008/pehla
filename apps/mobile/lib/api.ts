import { createClient } from "@cashvapas/shared";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
// Session tokens live in the Keychain / Keystore. The web build is only a preview, so it keeps the token in memory.
const native = Platform.OS !== "web";
let token: string | null = null;
export async function loadToken() { if (native) token = await SecureStore.getItemAsync("session").catch(() => null); return token; }
export async function saveToken(t: string | null) {
  token = t;
  if (native) await (t ? SecureStore.setItemAsync("session", t) : SecureStore.deleteItemAsync("session"));
}
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:4000";
export const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL ?? "http://localhost:3000";
export const api = createClient({
  baseUrl: API_URL,
  fetch: (url, init) => fetch(url, { ...init, credentials: "omit" }),
  headers: () => ({ "x-client": "mobile", ...(token ? { authorization: `Bearer ${token}` } : {}) }) as Record<string, string>,
});
