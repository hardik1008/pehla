export const CATEGORIES = [
  { id: "food", name: "Food & drink" }, { id: "fashion", name: "Fashion" },
  { id: "beauty", name: "Beauty" }, { id: "tech", name: "Tech" },
  { id: "learning", name: "Learning" }, { id: "home", name: "Home" },
  { id: "events", name: "Events" }, { id: "fitness", name: "Fitness" },
] as const;
export type Category = (typeof CATEGORIES)[number]["id"];

export type User = { id: string; email: string | null; phone: string | null; whatsapp: boolean; name: string; role: "user" | "admin"; isMember: boolean; refCode: string };
export type Offer = {
  id: string; title: string; details: string; publicBps: number; memberBps: number; sharerBps: number;
  orderCapPaise: number; holdDays: number; endsAt: string | null; coupon: string | null;
  brand: { slug: string; name: string; tagline: string; category: Category; palette: number; photo: string | null; customers: number; rating: number | null; ratings: number; partner: boolean };
};
export type Page<T> = { items: T[]; next: string | null };
export type Brand = Offer["brand"] & { id: string; story: string; websiteUrl: string; photos: string[]; traction: boolean };
export type Review = { id: string; rating: number; body: string; reply: string | null; createdAt: string; number: number };
export type BrandPage = { brand: Brand; offers: Offer[]; reviews: Review[] };
export type Traction = { brand: Offer["brand"]; orders: number; salesPaise: number; buyers: number; repeatBuyers: number; automatic: number; since: string | null; months: { month: string; orders: number; newCustomers: number }[] };
export type Backed = { backed: { brand: Offer["brand"]; number: number; since: string; orders: number; review: { rating: number; body: string } | null }[]; saved: { brand: Offer["brand"]; publicBps: number | null }[] };
export type Visits = { visits: { clickId: string; brandName: string; brandSlug: string; at: string }[]; reports: { id: string; brandName: string; orderRef: string; amountPaise: number; status: "open" | "approved" | "declined" | "escalated" | "closed"; auto: boolean; reason: string | null; decideBy: string; createdAt: string }[] };
export type ConnectMethod = "api" | "shopify" | "woocommerce" | "network" | "manual";
export type Connection = { method: ConnectMethod; status: "setup" | "live" | "failing"; problem: string | null; settings: Record<string, string>; testCode: string | null; testStarted: boolean; lastOrderAt: string | null; endpoint: string | null; steps: { id: "link" | "order" | "repeat" | "return"; done: boolean; note: string | null }[]; log: { id: string; source: string; outcome: "recorded" | "repeat" | "returned" | "test" | "ignored" | "rejected"; orderRef: string | null; reason: string | null; at: string }[] };
export type StudioOrders = { orders: { id: string; orderRef: string; amountPaise: number; refundedPaise: number; costPaise: number; status: "pending" | "confirmed" | "reversed"; source: string; createdAt: string; confirmAt: string; number: number | null }[]; missing: { id: string; orderRef: string; amountPaise: number; decideBy: string; createdAt: string; clickedAt: string }[] };
export type Business = { orders: number; salesPaise: number; cashbackPaise: number; feesPaise: number; buyers: number; tracked: number; repeatBuyers: number; buyersEver: number; storesLive: number; storesFailing: number; people: number; weeks: { week: string; salesPaise: number; buyers: number }[] };
export type Conversion = { id: string; brandName: string; brandSlug: string; amountPaise: number; rewardPaise: number; role: "buyer" | "sharer"; status: "pending" | "confirmed" | "reversed"; confirmAt: string; createdAt: string; clickedAt: string; refundedPaise: number; orderRef: string };
export type Payout = { id: string; amountPaise: number; upi: string; status: "requested" | "paid" | "failed"; createdAt: string };
export type Wallet = { pendingPaise: number; availablePaise: number; earnedPaise: number; minPayoutPaise: number; conversions: Conversion[]; payouts: Payout[] };

export type Drop = { id: string; offerId: string; title: string; bps: number; publicBps: number; memberBps: number; slots: number; left: number; startsAt: string; endsAt: string; orderCapPaise: number; holdMinutes: number; brand: Offer["brand"] };
export type Drops = { items: Drop[]; now: string };
export type MyDrops = { reminders: string[]; claims: { dropId: string; status: "held" | "ordered"; expiresAt: string }[] };
export type Notifications = { items: { id: string; title: string; body: string; href: string; unread: boolean; createdAt: string }[]; unread: number };
export const PUSH_TOPICS = [
  { id: "cashback", name: "Cashback", about: "Tracked, unlocked or cancelled" }, { id: "payouts", name: "Withdrawals", about: "Paid or failed" },
  { id: "drops", name: "Drops", about: "Ten minutes before the ones you picked" }, { id: "selling", name: "Your startup", about: "First order and low funds" },
] as const;
export type PushTopic = (typeof PUSH_TOPICS)[number]["id"];
export type PushSettings = { publicKey: string | null; muted: PushTopic[] };
export type Security = { passkeys: { id: string; name: string; createdAt: string; usedAt: string | null }[]; sessions: { id: string; label: string; createdAt: string; seenAt: string; current: boolean }[]; whatsappReady: boolean };
export type StudioDrop = { id: string; offerTitle: string; bps: number; slots: number; taken: number; orders: number; reminders: number; startsAt: string; endsAt: string; status: "review" | "approved" | "rejected" | "cancelled" };

export type StudioOffer = Omit<Offer, "brand"> & { status: "review" | "live" | "paused" | "rejected"; landingUrl: string; budgetPaise: number; spentPaise: number; clicks: number; orders: number; salesPaise: number };
export type StudioBrand = Brand & { status: "review" | "approved" | "suspended"; fundsPaise: number };
export type Studio = {
  brand: StudioBrand | null;
  /** Reports waiting for this founder's answer. */
  missing: number;
  offers: StudioOffer[];
  drops: StudioDrop[];
  daily: { day: string; clicks: number; orders: number; salesPaise: number }[];
};
export type AdminQueue = {
  brands: (Brand & { status: string; ownerEmail: string | null; fundsPaise: number; kind: "startup" | "partner"; creditPaise: number; connection: "setup" | "live" | "failing" | null; problem: string | null })[];
  missing: { id: string; brandName: string; orderRef: string; amountPaise: number; reason: string | null; createdAt: string; clickedAt: string; reports: number }[];
  offers: { id: string; title: string; brandName: string; landingUrl: string; memberBps: number; publicBps: number; sharerBps: number; budgetPaise: number }[];
  payouts: (Payout & { email: string })[];
  drops: { id: string; brandName: string; offerTitle: string; bps: number; slots: number; startsAt: string; endsAt: string; fundsPaise: number; maxCostPaise: number }[];
  revenuePaise: number;
  deadDeliveries: number;
};
export type AdminPerson = { id: string; email: string | null; phone: string | null; role: "user" | "admin"; isMember: boolean; createdAt: string; blockedAt: string | null; blockReason: string | null; availablePaise: number; pendingPaise: number; orders: number; returned: number; reports: number; brand: string | null };
export type AdminReview = { id: string; brandName: string; brandSlug: string; rating: number; body: string; reply: string | null; hidden: boolean; createdAt: string };
export type AuditEntry = { id: string; who: string | null; action: string; detail: Record<string, unknown> | null; at: string; what: string | null };
