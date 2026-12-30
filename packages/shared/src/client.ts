import type { AdminCampus, AdminDeals, AdminPerson, AdminQueue, AdminReview, AuditEntry, Backed, BrandPage, Business, Campus, Connection, ConnectMethod, Deal, Drops, Growth, MyDrops, Notifications, Offer, Page, PushSettings, PushTopic, Security, SellerRecord, Studio, StudioOrders, Topup, Traction, Visits, User, Wallet } from "./types";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export type Identifier = { email: string } | { phone: string };
export type CodeSent = { challengeId: string; devCode?: string };
/** `code` is set when the shop sells in chats: the shopper gives it to the seller. */
export type Visit = { url: string; code: string | null };
type PasskeyStart = { challengeId: string; options: any };
type Options = { baseUrl: string; headers?: () => Record<string, string> | Promise<Record<string, string>>; fetch?: typeof fetch };

/** Gives up on a server that never answers, so no button stays stuck. */
async function patient<T>(ms: number, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), ms);
  try { return await work(stop.signal); } finally { clearTimeout(timer); }
}
const offline = () => { throw new ApiError(0, "offline", "Can't reach Cashvapas. Check your connection and try again."); };
/** Quick taps on one switch: requests go one at a time and the last tap wins. `undo` runs only if that one fails. */
export function lastWins(send: (key: string, on: boolean) => Promise<unknown>, undo: (key: string, on: boolean) => void) {
  const want = new Map<string, boolean>(), busy = new Set<string>();
  return async (key: string, on: boolean) => {
    want.set(key, on);
    if (busy.has(key)) return;
    busy.add(key);
    try { while (want.has(key)) { const v = want.get(key)!; want.delete(key); await send(key, v).catch(() => { if (!want.has(key)) undo(key, !v); }); } } finally { busy.delete(key); }
  };
}
export function createClient({ baseUrl, headers, fetch: f = fetch }: Options) {
  async function call<T>(method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<T> {
    const h = await headers?.(), { res, data } = await patient(20_000, async (signal) => {
      const res = await f(baseUrl + path, {
        method, signal, credentials: "include",
        headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...h, ...extra },
        body: body === undefined ? undefined : JSON.stringify(body),
      }).catch(offline);
      // Cut off half way through a good answer: we can't tell what happened, so say so.
      return { res, data: (await res.json().catch(() => (res.ok ? offline() : null))) as any };
    });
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
    me: () => call<{ user: User | null; phoneLogin: boolean; autoLogin: boolean }>("GET", "/v1/me"),
    /** Development only, when the server has AUTO_LOGIN set. */
    autoLogin: () => call<{ user: User }>("POST", "/dev/login", {}),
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
    offers: (p: { q?: string; category?: string; cursor?: string; sort?: string; campus?: string; kind?: "startup" | "partner" } = {}) => call<Page<Offer>>("GET", `/v1/offers${qs(p)}`),
    campuses: () => call<{ campuses: Campus[] }>("GET", "/v1/campuses"),
    exportData: () => call<object>("GET", "/v1/account/export"),
    topups: () => call<{ topups: Topup[] }>("GET", "/v1/studio/topups"),
    startTopup: (amountPaise: number) => call<{ id: string; url: string }>("POST", "/v1/studio/topups", { amountPaise }),
    checkTopup: (id: string) => call<{ status: string }>("POST", `/v1/studio/topups/${encodeURIComponent(id)}/check`, {}),
    promote: (offerId: string, days: number) => call("POST", "/v1/studio/promote", { offerId, days }),
    growth: () => call<Growth>("GET", "/v1/admin/growth"),
    adminExport: (what: string, month: string) => call<{ name: string; csv: string }>("GET", `/v1/admin/export?what=${what}&month=${month}`),
    deals: () => call<{ deals: Deal[] }>("GET", "/v1/deals"),
    visitDeal: (id: string) => call<Visit>("POST", `/v1/deals/${id}/visit`, {}),
    adminDeals: () => call<AdminDeals>("GET", "/v1/admin/deals"),
    adminDealChannel: (id: string, on: boolean) => call("POST", `/v1/admin/deal-channels/${id}`, { on }),
    adminDealPaste: (text: string) => call<{ id: string }>("POST", "/v1/admin/deals", { text }),
    adminDealPublish: (id: string, d: { rev: number; title: string; url: string; pricePaise: number | null; wasPaise: number | null; code: string | null; days: number }) => call("POST", `/v1/admin/deals/${id}/publish`, d),
    adminDealRemove: (id: string) => call("POST", `/v1/admin/deals/${id}/remove`, {}),
    adminCampuses: () => call<{ campuses: AdminCampus[] }>("GET", "/v1/admin/campuses"),
    addCampus: (c: { name: string; city: string; domains: string[] }) => call("POST", "/v1/admin/campuses", c),
    pausePayouts: (on: boolean) => call("POST", "/v1/admin/payouts/pause", { on }),
    resolveAlert: (key: string) => call("POST", "/v1/admin/alerts/resolve", { key }),
    brand: (slug: string) => call<BrandPage>("GET", `/v1/brands/${encodeURIComponent(slug)}`),
    click: (offerId: string, ref?: string) => call<Visit>("POST", "/v1/clicks", { offerId, ref }),
    drops: () => call<Drops>("GET", "/v1/drops"),
    myDrops: () => call<MyDrops>("GET", "/v1/my-drops"),
    claimDrop: (id: string, ref?: string) => call<Visit & { expiresAt: string }>("POST", `/v1/drops/${id}/claim`, { ref }),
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
    requestGift: (amountPaise: number, shop: string, key: string) => call<{ id: string }>("POST", "/v1/gifts", { amountPaise, shop }, { "idempotency-key": key }),
    giftCode: (id: string) => call<{ code: string }>("POST", `/v1/gifts/${id}/code`, {}),
    adminGift: (id: string, d: { status: "sent"; code: string } | { status: "failed"; note: string }) => call("POST", `/v1/admin/gifts/${id}/settle`, d),
    studio: () => call<Studio>("GET", "/v1/studio"),
    createBrand: (b: unknown) => call<{ id: string }>("POST", "/v1/studio/brand", b),
    createOffer: (o: unknown) => call<{ id: string }>("POST", "/v1/studio/offers", o),
    setOfferStatus: (id: string, status: "live" | "paused") => call("POST", `/v1/studio/offers/${id}/status`, { status }),
    traction: (slug: string) => call<Traction>("GET", `/v1/brands/${encodeURIComponent(slug)}/traction`),
    backed: () => call<Backed>("GET", "/v1/backed"),
    save: (slug: string, on: boolean) => call("POST", `/v1/brands/${slug}/save`, { on }),
    review: (slug: string, rating: number, body: string) => call("POST", `/v1/brands/${slug}/review`, { rating, body }),
    visits: () => call<Visits>("GET", "/v1/visits"),
    reportMissing: (m: { clickId: string; orderRef?: string; amountPaise: number; paymentRef?: string }) => call<{ id: string; decideBy: string }>("POST", "/v1/missing", m),
    disputeOrder: (id: string, d: { amountPaise?: number; note: string; paymentRef?: string }) => call("POST", `/v1/orders/${id}/dispute`, d),
    escalateMissing: (id: string) => call("POST", `/v1/missing/${id}/escalate`, {}),
    leaving: () => call<{ availablePaise: number; pendingPaise: number; pointsPaise: number }>("GET", "/v1/account/leaving"),
    deleteAccount: (lose: number) => call("POST", "/v1/account/delete", { lose }),
    detectStore: () => call<{ method: ConnectMethod; opened: boolean }>("POST", "/v1/studio/connect/detect", {}),
    connection: () => call<{ connection: Connection | null }>("GET", "/v1/studio/connect"),
    connect: (c: { method: ConnectMethod; settings?: object; secret?: string }) => call<{ secret: string | null; brandId: string }>("POST", "/v1/studio/connect", c),
    testConnection: () => call<Visit>("POST", "/v1/studio/connect/test", {}),
    studioOrders: () => call<StudioOrders>("GET", "/v1/studio/orders"),
    addOrder: (code: string, amountPaise: number) => call<{ status: string }>("POST", "/v1/studio/orders", { code, amountPaise }),
    cancelOrder: (id: string) => call("POST", `/v1/studio/orders/${id}/cancel`, {}),
    answerMissing: (id: string, d: { approve: true } | { approve: false; reason: string }) => call("POST", `/v1/studio/missing/${id}`, d),
    replyReview: (id: string, reply: string) => call("POST", `/v1/studio/reviews/${id}/reply`, { reply }),
    shareTraction: (on: boolean) => call("POST", "/v1/studio/traction", { on }),
    arrangePhotos: (ids: string[], remove?: string) => call("POST", "/v1/studio/photos/arrange", { ids, remove }),
    addPhoto: async (file: Blob) => {
      const h = await headers?.(), res = await patient(120_000, (signal) => f(`${baseUrl}/v1/studio/photos`, { method: "POST", signal, credentials: "include", headers: { "content-type": file.type, ...h }, body: file })).catch(offline);
      const data = (await res.json().catch(() => null)) as any;
      if (!res.ok) throw new ApiError(res.status, data?.code ?? "error", data?.message ?? "That photo is too big. Use one under 10 MB.");
      return data as { id: string };
    },
    adminPeople: (q: string) => call<{ people: AdminPerson[] }>("GET", `/v1/admin/people?q=${encodeURIComponent(q)}`),
    adminBlock: (id: string, d: { on: true; reason: string } | { on: false }) => call("POST", `/v1/admin/people/${id}/block`, d),
    adminReviews: () => call<{ reviews: AdminReview[] }>("GET", "/v1/admin/reviews"),
    adminActivity: () => call<{ entries: AuditEntry[] }>("GET", "/v1/admin/activity"),
    business: () => call<Business>("GET", "/v1/admin/business"),
    addPartner: (p: unknown) => call<{ id: string; slug: string; secret: string | null }>("POST", "/v1/admin/partners", p),
    partnerRates: (id: string, r: { commissionBps: number; publicBps: number }) => call("POST", `/v1/admin/partners/${id}/rates`, r),
    adminConnection: (id: string) => call<{ connection: Connection | null }>("GET", `/v1/admin/brands/${id}/connect`),
    adminTest: (id: string) => call<Visit>("POST", `/v1/admin/brands/${id}/connect/test`, {}),
    adminSellerRecord: (id: string) => call<SellerRecord>("GET", `/v1/admin/brands/${id}/record`),
    adminMissing: (id: string, d: { approve: true } | { approve: false; reason: string }) => call("POST", `/v1/admin/missing/${id}`, d),
    adminHideReview: (id: string) => call("POST", `/v1/admin/reviews/${id}/hide`, {}),
    adminQueue: () => call<AdminQueue>("GET", "/v1/admin/queue"),
    adminBrand: (id: string, status: string) => call("POST", `/v1/admin/brands/${id}/status`, { status }),
    adminOffer: (id: string, status: string) => call("POST", `/v1/admin/offers/${id}/status`, { status }),
    adminFund: (id: string, amountPaise: number, reference: string) => call("POST", `/v1/admin/brands/${id}/funds`, { amountPaise, reference }),
    adminPayout: (id: string, status: "paid" | "failed" | "send", reference: string) => call("POST", `/v1/admin/payouts/${id}/settle`, { status, reference }),
  };
}
export type Client = ReturnType<typeof createClient>;
