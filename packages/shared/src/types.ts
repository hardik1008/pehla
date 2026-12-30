import type { Reward } from "./money";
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
  brand: { slug: string; name: string; tagline: string; category: Category; palette: number; photo: string | null; customers: number; rating: number | null; ratings: number; partner: boolean; reward: Reward };
};
export type Page<T> = { items: T[]; next: string | null; sponsored?: T[] };
export type Campus = { slug: string; name: string; city: string; startups: number };
export type AdminCampus = Campus & { id: string; domains: string[]; people: number };
export type Brand = Offer["brand"] & { id: string; story: string; websiteUrl: string; photos: string[]; traction: boolean; campus: string | null };
export type Review = { id: string; rating: number; body: string; reply: string | null; createdAt: string; number: number };
export type BrandPage = { brand: Brand; offers: Offer[]; reviews: Review[] };
export type Traction = { brand: Offer["brand"]; orders: number; salesPaise: number; buyers: number; repeatBuyers: number; automatic: number; since: string | null; months: { month: string; orders: number; newCustomers: number }[] };
export type Backed = { backed: { brand: Offer["brand"]; number: number; since: string; orders: number; review: { rating: number; body: string } | null }[]; saved: { brand: Offer["brand"]; publicBps: number | null }[] };
export type Visits = { visits: { clickId: string; brandName: string; brandSlug: string; /** Set when the shop sells in chats: what they gave the seller. */ code: string | null; at: string }[]; reports: { id: string; brandName: string; orderRef: string; amountPaise: number; status: "open" | "approved" | "declined" | "escalated" | "closed"; auto: boolean; reason: string | null; decideBy: string; createdAt: string }[] };
export type ConnectMethod = "api" | "shopify" | "woocommerce" | "network" | "manual" | "tag";
export type Connection = { method: ConnectMethod; status: "setup" | "live" | "failing"; problem: string | null; settings: Record<string, string>; testCode: string | null; testStarted: boolean; lastOrderAt: string | null; endpoint: string | null; steps: { id: "link" | "order" | "repeat" | "return"; done: boolean; note: string | null }[]; log: { id: string; source: string; outcome: "recorded" | "repeat" | "returned" | "test" | "ignored" | "rejected"; orderRef: string | null; reason: string | null; at: string }[] };
export type StudioOrders = { orders: { id: string; orderRef: string; amountPaise: number; refundedPaise: number; costPaise: number; status: "pending" | "confirmed" | "reversed"; source: string; createdAt: string; confirmAt: string; number: number | null }[]; missing: { id: string; orderRef: string; amountPaise: number; decideBy: string; createdAt: string; clickedAt: string; chat: boolean; paymentRef: string | null }[] };
export type Business = { orders: number; salesPaise: number; cashbackPaise: number; feesPaise: number; buyers: number; tracked: number; repeatBuyers: number; buyersEver: number; storesLive: number; storesFailing: number; people: number; weeks: { week: string; salesPaise: number; buyers: number }[] };
export type Conversion = { id: string; brandName: string; brandSlug: string; amountPaise: number; rewardPaise: number; role: "buyer" | "sharer"; status: "pending" | "confirmed" | "reversed"; confirmAt: string; createdAt: string; clickedAt: string; refundedPaise: number; orderRef: string; /** A chat seller typed it in, so the shopper may ask us to check it. */ canDispute: boolean; checking: boolean; reward: Reward; partner: boolean };
export type Payout = { id: string; amountPaise: number; upi: string; status: "requested" | "paid" | "failed"; createdAt: string };
/** Why a person looks at a withdrawal before it's sent. */
export const PAYOUT_FLAGS = { shared_upi: "Another account uses this UPI ID", large: "Large amount for one day", returns: "Half or more of their orders were returned", reports: "Three or more missing orders were approved without the store’s answer", sharing: "Sharing rewards come from only one or two people", blocked: "This account was blocked" } as const;
export type PayoutFlag = keyof typeof PAYOUT_FLAGS;
export type Topup = { id: string; amountPaise: number; status: "open" | "paid"; returnedPaise: number; createdAt: string };
export type Growth = {
  months: { month: string; orders: number; buyers: number; newBuyers: number; salesPaise: number; feesPaise: number; sponsoredPaise: number; costPaise: number }[];
  /** `back[0]` is how many of them bought again the month after their first order. */
  cohorts: { month: string; size: number; back: number[] }[];
  ripeBuyers: number; cameBack: number; orders: number; tracked: number; selling: number; paidOnce: number; paidAgain: number;
  campuses: { name: string; people: number; buyers: number; salesPaise: number }[];
};
export type Wallet = { pendingPaise: number; availablePaise: number; earnedPaise: number; minPayoutPaise: number; conversions: Conversion[]; payouts: Payout[]; points: { pendingPaise: number; availablePaise: number; gifts: GiftCard[] } };
export type GiftCard = { id: string; shop: string; amountPaise: number; status: "requested" | "sent" | "failed"; createdAt: string };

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
  promotions: { offerId: string; startsAt: string; endsAt: string; amountPaise: number }[];
  pricing: { feeBps: number; promoDayPaise: number; promoPlaces: number; topups: boolean };
  daily: { day: string; clicks: number; orders: number; salesPaise: number }[];
};
/** Something on sale elsewhere that the team picked. `store` is set when the same shop is here too, and `tracked` means the deal itself counts as a visit to it. */
export type Deal = { id: string; title: string; url: string; host: string; pricePaise: number | null; wasPaise: number | null; code: string | null; postedAt: string; endsAt: string | null; channel: string | null; postUrl: string | null; store: { slug: string; name: string; reward: Reward; bps: number; tracked: boolean } | null };
export type AdminDeals = {
  bot: { on: boolean; username: string | null };
  channels: { id: string; title: string; username: string | null; status: "waiting" | "on" | "off" | "gone"; lastPostAt: string | null; live: number }[];
  /** `link` says whether we could follow the link to the shop. Send `rev` back, so an edit in between isn't missed. */
  deals: (Deal & { body: string; link: "new" | "ok" | "unknown"; status: "review" | "live"; rev: number; edited: boolean })[];
};
export type AdminQueue = {
  deals: number;
  gifts: { id: string; shop: string; amountPaise: number; createdAt: string; email: string }[];
  brands: (Brand & { status: string; ownerEmail: string | null; fundsPaise: number; kind: "startup" | "partner"; creditPaise: number; inApp: boolean; /** Partner stores only. */ publicBps: number | null; commissionBps: number | null; connection: "setup" | "live" | "failing" | null; problem: string | null })[];
  missing: { id: string; brandName: string; orderRef: string; amountPaise: number; reason: string | null; createdAt: string; clickedAt: string; paymentRef: string | null; reports: number; /** Set when the shopper questions an order we already have. */ note: string | null; orderStatus: string | null; orderPaise: number | null }[];
  offers: { id: string; title: string; brandName: string; landingUrl: string; memberBps: number; publicBps: number; sharerBps: number; budgetPaise: number }[];
  payouts: (Payout & { email: string; stage: "review" | "queued" | "sent" | "stuck"; flags: PayoutFlag[]; problem: string | null })[];
  payoutMode: "manual" | "auto" | "paused";
  alerts: { key: string; title: string; detail: string; times: number; firstAt: string; lastAt: string }[];
  drops: { id: string; brandName: string; offerTitle: string; bps: number; slots: number; startsAt: string; endsAt: string; fundsPaise: number; maxCostPaise: number }[];
  revenuePaise: number;
  deadDeliveries: number;
};
export type SellerRecord = { orders: number; returned: number; refused: number; silent: number; overruled: number };
export type AdminPerson = { id: string; email: string | null; phone: string | null; role: "user" | "admin"; isMember: boolean; createdAt: string; blockedAt: string | null; blockReason: string | null; availablePaise: number; pendingPaise: number; orders: number; returned: number; reports: number; brand: string | null };
export type AdminReview = { id: string; brandName: string; brandSlug: string; rating: number; body: string; reply: string | null; hidden: boolean; createdAt: string };
export type AuditEntry = { id: string; who: string | null; action: string; detail: Record<string, unknown> | null; at: string; what: string | null };
