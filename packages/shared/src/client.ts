import type { AdminRisk, BillPage, Contact, DecisionCode, Hours, Listing, MyOrder, StudioBill, BillGood, BillOffer, TicketOutcome, AdminBrandProfile, AdminMoney, AdminOrder, AdminOrderRow, AdminTicket, BrandCheck, Product, Profile, Sharing, Statement, StudioCustomers, StudioProduct, SystemState, Takeouts, Ticket, TicketTopic, AdminCampus, AdminDeals, AdminPerson, AdminQueue, AdminReview, AdminTeam, AuditEntry, Backed, BrandPage, BrandTeam, Business, Campus, Connection, ConnectMethod, Deal, Drops, Growth, MyDrops, MyPlaceOrder, Notifications, Offer, PlacePage, Page, PushSettings, PushTopic, Security, SellerRecord, Studio, StudioOrders, StudioPlace, StudioPlaceOrders, Topup, Traction, Visits, User, Wallet } from "./types";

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
    offers: (p: { q?: string; category?: string; cursor?: string; sort?: string; campus?: string; kind?: "startup" | "partner"; sells?: string; open?: string; rate?: string } = {}) => call<Page<Offer>>("GET", `/v1/offers${qs(p)}`),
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
    adminDealPaste: (text: string) => call<{ id: string }>("POST", "/v1/admin/deals", { text }),
    adminDealPublish: (id: string, d: { rev: number; title: string; url: string; pricePaise: number | null; wasPaise: number | null; code: string | null; days: number }) => call("POST", `/v1/admin/deals/${id}/publish`, d),
    adminDealRemove: (id: string) => call("POST", `/v1/admin/deals/${id}/remove`, {}),
    adminCampuses: () => call<{ campuses: AdminCampus[] }>("GET", "/v1/admin/campuses"),
    addCampus: (c: { name: string; city: string; domains: string[] }) => call("POST", "/v1/admin/campuses", c),
    pausePayouts: (on: boolean) => call("POST", "/v1/admin/payouts/pause", { on }),
    resolveAlert: (key: string) => call("POST", "/v1/admin/alerts/resolve", { key }),
    brand: (slug: string) => call<BrandPage>("GET", `/v1/brands/${encodeURIComponent(slug)}`),
    /** With a product, it opens that product's own page if the shop has one. */
    click: (offerId: string, ref?: string, productId?: string) => call<Visit>("POST", "/v1/clicks", { offerId, ref, productId }),
    products: (p: { q?: string; category?: string; campus?: string; kind?: string; max?: string; all?: string; sort?: string; page?: string } = {}) => call<Page<Product>>("GET", `/v1/products${qs(p)}`),
    product: (id: string) => call<{ product: Product }>("GET", `/v1/products/${encodeURIComponent(id)}`),
    profile: () => call<Profile>("GET", "/v1/profile"),
    sharing: () => call<Sharing>("GET", "/v1/sharing"),
    tickets: () => call<{ tickets: Ticket[] }>("GET", "/v1/support"),
    ticket: (id: string) => call<Ticket>("GET", `/v1/support/${id}`),
    askSupport: (t: { topic: TicketTopic; body: string; conversionId?: string; orderId?: string; payoutId?: string }) => call<{ id: string }>("POST", "/v1/support", t),
    replyTicket: (id: string, body: string) => call("POST", `/v1/support/${id}/reply`, { body }),
    closeTicket: (id: string) => call("POST", `/v1/support/${id}/close`, {}),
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
    adminDrop: (id: string, status: string, reason?: string) => call("POST", `/v1/admin/drops/${id}/status`, { status, reason }),
    wallet: () => call<Wallet>("GET", "/v1/wallet"),
    withdraw: (amountPaise: number, upi: string, key: string) => call<{ id: string }>("POST", "/v1/payouts", { amountPaise, upi }, { "idempotency-key": key }),
    requestGift: (amountPaise: number, shop: string, key: string) => call<{ id: string }>("POST", "/v1/gifts", { amountPaise, shop }, { "idempotency-key": key }),
    giftCode: (id: string) => call<{ code: string }>("POST", `/v1/gifts/${id}/code`, {}),
    adminGift: (id: string, d: { status: "sent"; code: string } | { status: "failed"; note: string }) => call("POST", `/v1/admin/gifts/${id}/settle`, d),
    studio: () => call<Studio>("GET", "/v1/studio"),
    studioProducts: () => call<{ products: StudioProduct[]; max: number }>("GET", "/v1/studio/products"),
    saveProduct: (id: string | null, p: Omit<StudioProduct, "id" | "hiddenReason">) => call<{ id?: string }>("POST", id ? `/v1/studio/products/${id}` : "/v1/studio/products", p),
    removeProduct: (id: string) => call("POST", `/v1/studio/products/${id}/remove`, {}),
    editBrand: (b: unknown) => call<{ waiting: boolean }>("POST", "/v1/studio/brand/details", b),
    editOffer: (id: string, o: unknown) => call<{ review: boolean }>("POST", `/v1/studio/offers/${id}`, o),
    customers: (page = 0, repeat = false) => call<StudioCustomers>("GET", `/v1/studio/customers?page=${page}${repeat ? "&repeat=1" : ""}`),
    statement: (month: string) => call<Statement>("GET", `/v1/studio/statement?month=${month}`),
    takeouts: () => call<Takeouts>("GET", "/v1/studio/takeouts"),
    /** `key` is made once per request, so a repeated tap can't take money out twice. */
    takeOut: (t: { key: string; amountPaise: number; upi: string }) => call<{ id: string }>("POST", "/v1/studio/takeouts", t),
    createBrand: (b: unknown) => call<{ id: string }>("POST", "/v1/studio/brand", b),
    createOffer: (o: unknown) => call<{ id: string }>("POST", "/v1/studio/offers", o),
    setOfferStatus: (id: string, status: "live" | "paused" | "archived") => call("POST", `/v1/studio/offers/${id}/status`, { status }),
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
    studioOrders: (q = "", page = 0) => call<StudioOrders>("GET", `/v1/studio/orders${qs({ q, page: page ? String(page) : undefined })}`),
    addOrder: (code: string, amountPaise: number) => call<{ status: string }>("POST", "/v1/studio/orders", { code, amountPaise }),
    cancelOrder: (id: string) => call("POST", `/v1/studio/orders/${id}/cancel`, {}),
    place: (code: string) => call<PlacePage>("GET", `/v1/at/${encodeURIComponent(code)}`),
    /** `key` is made once per bill, so a repeated tap can't make two orders. */
    /** One purchase a line, whichever way it was made. */
    myOrders: (page = 0) => call<{ orders: MyOrder[]; next: number | null }>("GET", `/v1/my-orders?page=${page}`),
    bill: (token: string) => call<BillPage>("GET", `/v1/bills/${encodeURIComponent(token)}`),
    approveBill: (token: string, version: number, ref?: string) => call<{ id: string }>("POST", `/v1/bills/${encodeURIComponent(token)}/approve`, { version, ref }),
    gotPlaceOrder: (id: string) => call("POST", `/v1/place-orders/${id}/got`, {}),
    placeOrder: (code: string, o: { offerId: string; amountPaise: number; key: string; ref?: string; version?: number; items?: { productId: string; qty: number }[] }) => call<{ id: string }>("POST", `/v1/at/${encodeURIComponent(code)}/orders`, o),
    myPlaceOrders: () => call<{ orders: MyPlaceOrder[] }>("GET", "/v1/place-orders"),
    myPlaceOrder: (id: string) => call<MyPlaceOrder>("GET", `/v1/place-orders/${id}`),
    sayPaid: (id: string, p: { method: "cash" | "upi"; paymentRef?: string }) => call("POST", `/v1/place-orders/${id}/paid`, p),
    cancelPlaceOrder: (id: string) => call("POST", `/v1/place-orders/${id}/cancel`, {}),
    agreeAmount: (id: string, amountPaise: number) => call("POST", `/v1/place-orders/${id}/agree`, { amountPaise }),
    reportPlaceOrder: (id: string) => call<{ id: string; decideBy: string }>("POST", `/v1/place-orders/${id}/report`, {}),
    studioPlaceOrders: () => call<StudioPlaceOrders>("GET", "/v1/studio/place-orders"),
    billChoices: () => call<{ offers: BillOffer[]; items: BillGood[] }>("GET", "/v1/studio/bills"),
    startBill: (b: { offerId: string; amountPaise?: number; items?: { productId: string; qty: number }[] }) => call<{ id: string; url: string; expiresAt: string }>("POST", "/v1/studio/bills", b),
    studioBill: (id: string) => call<StudioBill>("GET", `/v1/studio/bills/${id}`),
    cancelBill: (id: string) => call("POST", `/v1/studio/bills/${id}/cancel`, {}),
    /** Without `items`, all of it. */
    handOver: (id: string, items?: { id: number; handed: number }[]) => call<{ handover: string }>("POST", `/v1/studio/place-orders/${id}/handed`, { items }),
    confirmPlaceOrder: (id: string, amountPaise: number, later = false) => call<{ status: "accepted" | "asked" }>("POST", `/v1/studio/place-orders/${id}/confirm`, { amountPaise, later }),
    declinePlaceOrder: (id: string, reason: string) => call("POST", `/v1/studio/place-orders/${id}/decline`, { reason }),
    returnPlaceOrder: (id: string, r: { key: string; amountPaise?: number }) => call<{ status: string }>("POST", `/v1/studio/place-orders/${id}/return`, r),
    places: () => call<{ places: StudioPlace[]; max: number }>("GET", "/v1/studio/places"),
    addPlace: (name: string) => call<{ id: string; code: string }>("POST", "/v1/studio/places", { name }),
    editPlace: (id: string, p: { name?: string; active?: boolean; address?: string; hours?: Hours | null; listed?: boolean }) => call("POST", `/v1/studio/places/${id}`, p),
    newPlaceCode: (id: string) => call<{ code: string }>("POST", `/v1/studio/places/${id}/code`, {}),
    /** The application as far as they got, kept on our side so they can finish it on another phone. */
    draft: () => call<{ data: Record<string, unknown> | null; savedAt: string | null }>("GET", "/v1/studio/draft"),
    saveDraft: (data: Record<string, unknown>) => call<{ savedAt: string }>("POST", "/v1/studio/draft", { data }),
    setContact: (c: Contact & { billBy: "any" | "items" }) => call("POST", "/v1/studio/brand/contact", c),
    setListing: (listing: Listing) => call("POST", "/v1/studio/brand/listing", { listing }),
    sendBrand: () => call("POST", "/v1/studio/brand/send", {}),
    team: () => call<BrandTeam>("GET", "/v1/studio/team"),
    invite: (email: string) => call("POST", "/v1/studio/team", { email }),
    removeMember: (id: string) => call("POST", `/v1/studio/team/${id}/remove`, {}),
    leaveTeam: () => call("POST", "/v1/studio/team/leave", {}),
    answerInvite: (id: string, accept: boolean) => call("POST", `/v1/studio/invites/${id}`, { accept }),
    answerMissing: (id: string, d: { approve: true } | { approve: false; reason: string }) => call("POST", `/v1/studio/missing/${id}`, d),
    replyReview: (id: string, reply: string) => call("POST", `/v1/studio/reviews/${id}/reply`, { reply }),
    shareTraction: (on: boolean) => call("POST", "/v1/studio/traction", { on }),
    arrangePhotos: (ids: string[], remove?: string) => call("POST", "/v1/studio/photos/arrange", { ids, remove }),
    addPhoto: async (file: Blob, product = false) => {
      const h = await headers?.(), res = await patient(120_000, (signal) => f(`${baseUrl}/v1/studio/${product ? "product-photos" : "photos"}`, { method: "POST", signal, credentials: "include", headers: { "content-type": file.type, ...h }, body: file })).catch(offline);
      const data = (await res.json().catch(() => null)) as any;
      if (!res.ok) throw new ApiError(res.status, data?.code ?? "error", data?.message ?? "That photo is too big. Use one under 10 MB.");
      return data as { id: string };
    },
    adminPeople: (q: string) => call<{ people: AdminPerson[] }>("GET", `/v1/admin/people?q=${encodeURIComponent(q)}`),
    adminBlock: (id: string, d: { on: true; reason: string } | { on: false }) => call("POST", `/v1/admin/people/${id}/block`, d),
    adminTeam: () => call<AdminTeam>("GET", "/v1/admin/team"),
    setStaff: (email: string, level: "operations" | "admin" | null) => call("POST", "/v1/admin/team", { email, level }),
    adminReviews: () => call<{ reviews: AdminReview[] }>("GET", "/v1/admin/reviews"),
    adminActivity: () => call<{ entries: AuditEntry[] }>("GET", "/v1/admin/activity"),
    business: () => call<Business>("GET", "/v1/admin/business"),
    addStartup: (s: unknown) => call<{ id: string; slug: string }>("POST", "/v1/admin/startups", s),
    addPartner: (p: unknown) => call<{ id: string; slug: string; secret: string | null }>("POST", "/v1/admin/partners", p),
    partnerRates: (id: string, r: { commissionBps: number; publicBps: number }) => call("POST", `/v1/admin/partners/${id}/rates`, r),
    adminConnection: (id: string) => call<{ connection: Connection | null }>("GET", `/v1/admin/brands/${id}/connect`),
    adminTest: (id: string) => call<Visit>("POST", `/v1/admin/brands/${id}/connect/test`, {}),
    adminSellerRecord: (id: string) => call<SellerRecord>("GET", `/v1/admin/brands/${id}/record`),
    adminTake: (what: "support" | "missing", id: string, on: boolean) => call("POST", `/v1/admin/${what}/${id}/take`, { on }),
    adminRisk: (show: "open" | "decided") => call<AdminRisk>("GET", `/v1/admin/risk?show=${show}`),
    adminRiskDecide: (id: string, d: { status: "cleared" | "acted"; note: string; tell?: string }) => call("POST", `/v1/admin/risk/${id}`, d),
    adminPlacement: (id: string, d: { category: string; campus: string | null; reason: string }) => call("POST", `/v1/admin/brands/${id}/placement`, d),
    adminMissing: (id: string, d: { approve: true; code: DecisionCode } | { approve: false; code: DecisionCode; reason: string }) => call("POST", `/v1/admin/missing/${id}`, d),
    adminHideReview: (id: string) => call("POST", `/v1/admin/reviews/${id}/hide`, {}),
    adminQueue: () => call<AdminQueue>("GET", "/v1/admin/queue"),
    adminBrand: (id: string, d: { status: "approved" } | { status: "suspended" | "changes" | "rejected"; reason: string }) => call("POST", `/v1/admin/brands/${id}/status`, d),
    adminProfile: (id: string) => call<AdminBrandProfile>("GET", `/v1/admin/brands/${id}/profile`),
    adminCheck: (id: string, d: { item: BrandCheck; on: boolean; note?: string }) => call("POST", `/v1/admin/brands/${id}/checks`, d),
    adminDetails: (id: string, d: { approve: true; askedAt: string } | { approve: false; askedAt: string; reason: string }) => call("POST", `/v1/admin/brands/${id}/details`, d),
    adminHideProduct: (id: string, reason: string | null) => call("POST", `/v1/admin/products/${id}/hide`, { reason }),
    adminOrders: (q: string) => call<{ orders: AdminOrderRow[] }>("GET", `/v1/admin/orders?q=${encodeURIComponent(q)}`),
    adminOrder: (id: string) => call<AdminOrder>("GET", `/v1/admin/orders/${id}`),
    adminTickets: (show: "open" | "answered" | "closed") => call<{ tickets: AdminTicket[] }>("GET", `/v1/admin/support?show=${show}`),
    adminTicket: (id: string) => call<AdminTicket>("GET", `/v1/admin/support/${id}`),
    adminAnswer: (id: string, d: { body: string } | { note: string } | { close: true; outcome: TicketOutcome; resolution: string }) => call("POST", `/v1/admin/support/${id}`, d),
    adminMoney: () => call<AdminMoney>("GET", "/v1/admin/money"),
    adminApprove: (id: string, approve: boolean) => call("POST", `/v1/admin/approvals/${id}`, { approve }),
    adminTakeout: (id: string, status: "paid" | "failed", reference: string) => call<{ waiting: boolean }>("POST", `/v1/admin/takeouts/${id}/settle`, { status, reference }),
    adminSystem: () => call<SystemState>("GET", "/v1/admin/system"),
    adminOffer: (id: string, status: string, reason?: string) => call("POST", `/v1/admin/offers/${id}/status`, { status, reason }),
    /** `waiting`: it's large, so a second person has to agree first. */
    adminFund: (id: string, amountPaise: number, reference: string) => call<{ waiting: boolean }>("POST", `/v1/admin/brands/${id}/funds`, { amountPaise, reference }),
    adminPayout: (id: string, status: "paid" | "failed" | "send", reference: string) => call<{ waiting: boolean }>("POST", `/v1/admin/payouts/${id}/settle`, { status, reference }),
  };
}
export type Client = ReturnType<typeof createClient>;
