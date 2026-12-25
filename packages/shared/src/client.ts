import type { AdminQueue, Brand, Drops, MyDrops, Notifications, Offer, Page, PushSettings, PushTopic, Security, Studio, User, Wallet } from "./types";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export type Identifier = { email: string } | { phone: string };
export type CodeSent = { challengeId: string; devCode?: string };
type PasskeyStart = { challengeId: string; options: any };
type Options = { baseUrl: string; headers?: () => Record<string, string> | Promise<Record<string, string>>; fetch?: typeof fetch };

export function createClient({ baseUrl, headers, fetch: f = fetch }: Options) {
  async function call<T>(method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<T> {
    const res = await f(baseUrl + path, {
      method,
      credentials: "include",
      headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...(await headers?.()), ...extra },
      body: body === undefined ? undefined : JSON.stringify(body),
    }).catch(() => { throw new ApiError(0, "offline", "Can't reach Pehla. Check your connection and try again."); });
    const data = (await res.json().catch(() => null)) as any;
    if (!res.ok) throw new ApiError(res.status, data?.code ?? "error", data?.message ?? "Something went wrong. Try again.");
    return data as T;
  }
  const qs = (o: Record<string, string | undefined>) => {
    const parts = Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v!)}`);
    return parts.length ? `?${parts.join("&")}` : "";
  };
  return {
    requestCode: (to: Identifier) => call<CodeSent>("POST", "/v1/auth/code", to),
    verifyCode: (challengeId: string, code: string, whatsapp = false) => call<{ user: User; token?: string }>("POST", "/v1/auth/verify", { challengeId, code, whatsapp }),
    logout: () => call("POST", "/v1/auth/logout", {}),
    me: () => call<{ user: User | null; phoneLogin: boolean }>("GET", "/v1/me"),
    passkeyOptions: () => call<PasskeyStart>("POST", "/v1/auth/passkey/options", {}),
    passkeyLogin: (challengeId: string, response: unknown) => call<{ user: User }>("POST", "/v1/auth/passkey", { challengeId, response }),
    confirmCode: () => call<CodeSent & { sentTo: string }>("POST", "/v1/auth/confirm/code", {}),
    confirm: (challengeId: string, code: string) => call("POST", "/v1/auth/confirm", { challengeId, code }),
    confirmPasskey: (challengeId: string, response: unknown) => call("POST", "/v1/auth/confirm/passkey", { challengeId, response }),
    linkCode: (to: Identifier) => call<CodeSent>("POST", "/v1/account/link/code", to),
    link: (challengeId: string, code: string, whatsapp = false) => call<{ user: User }>("POST", "/v1/account/link", { challengeId, code, whatsapp }),
    setWhatsapp: (on: boolean) => call("POST", "/v1/account/whatsapp", { on }),
    security: () => call<Security>("GET", "/v1/account/security"),
    passkeyAddOptions: () => call<PasskeyStart>("POST", "/v1/account/passkeys/options", {}),
    addPasskey: (challengeId: string, response: unknown) => call("POST", "/v1/account/passkeys", { challengeId, response }),
    removePasskey: (id: string) => call("POST", "/v1/account/passkeys/remove", { id }),
    revokeSession: (id: string | null) => call("POST", "/v1/account/sessions/revoke", { id }),
    offers: (p: { q?: string; category?: string; cursor?: string } = {}) => call<Page<Offer>>("GET", `/v1/offers${qs(p)}`),
    brand: (slug: string) => call<{ brand: Brand; offers: Offer[] }>("GET", `/v1/brands/${encodeURIComponent(slug)}`),
    click: (offerId: string, ref?: string) => call<{ url: string }>("POST", "/v1/clicks", { offerId, ref }),
    drops: () => call<Drops>("GET", "/v1/drops"),
    myDrops: () => call<MyDrops>("GET", "/v1/my-drops"),
    claimDrop: (id: string, ref?: string) => call<{ url: string; expiresAt: string }>("POST", `/v1/drops/${id}/claim`, { ref }),
    remindDrop: (id: string, on: boolean) => call("POST", `/v1/drops/${id}/remind`, { on }),
    notifications: () => call<Notifications>("GET", "/v1/notifications"),
    readNotifications: () => call("POST", "/v1/notifications/read", {}),
    push: () => call<PushSettings>("GET", "/v1/push"),
    addDevice: (d: { kind: "web"; token: string; keys: { p256dh: string; auth: string } } | { kind: "expo"; token: string }) => call("POST", "/v1/push/devices", d),
    removeDevice: (token: string) => call("POST", "/v1/push/devices/remove", { token }),
    setPushTopic: (topic: PushTopic, on: boolean) => call("POST", "/v1/push/topics", { topic, on }),
    testPush: () => call("POST", "/v1/push/test", {}),
    createDrop: (d: unknown) => call<{ id: string }>("POST", "/v1/studio/drops", d),
    adminDrop: (id: string, status: string) => call("POST", `/v1/admin/drops/${id}/status`, { status }),
    wallet: () => call<Wallet>("GET", "/v1/wallet"),
    withdraw: (amountPaise: number, upi: string, key: string) => call<{ id: string }>("POST", "/v1/payouts", { amountPaise, upi }, { "idempotency-key": key }),
    studio: () => call<Studio>("GET", "/v1/studio"),
    createBrand: (b: unknown) => call<{ id: string }>("POST", "/v1/studio/brand", b),
    createOffer: (o: unknown) => call<{ id: string }>("POST", "/v1/studio/offers", o),
    setOfferStatus: (id: string, status: "live" | "paused") => call("POST", `/v1/studio/offers/${id}/status`, { status }),
    rotateSecret: () => call<{ brandId: string; secret: string }>("POST", "/v1/studio/secret", {}),
    adminQueue: () => call<AdminQueue>("GET", "/v1/admin/queue"),
    adminBrand: (id: string, status: string) => call("POST", `/v1/admin/brands/${id}/status`, { status }),
    adminOffer: (id: string, status: string) => call("POST", `/v1/admin/offers/${id}/status`, { status }),
    adminFund: (id: string, amountPaise: number, reference: string) => call("POST", `/v1/admin/brands/${id}/funds`, { amountPaise, reference }),
    adminPayout: (id: string, status: "paid" | "failed", reference: string) => call("POST", `/v1/admin/payouts/${id}/settle`, { status, reference }),
  };
}
export type Client = ReturnType<typeof createClient>;
