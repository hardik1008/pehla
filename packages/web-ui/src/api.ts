import { createClient } from "@cashvapas/shared";
/** Browser client. Goes through our own origin, so the session cookie stays first-party. */
export const api = createClient({ baseUrl: "/api", fetch: (...a) => fetch(...a) });
