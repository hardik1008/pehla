import "server-only";
import { createClient } from "@cashvapas/shared";
const key = process.env.INTERNAL_KEY;
/** Server client for public pages. Never sends user data; results are shared for 15 seconds. */
export const serverApi = createClient({
  baseUrl: process.env.API_URL ?? "http://localhost:4000",
  headers: () => (key ? { "x-internal-key": key } : ({} as Record<string, string>)),
  fetch: (url, init) => fetch(url, { ...init, credentials: undefined, next: { revalidate: 15 } } as RequestInit),
});
