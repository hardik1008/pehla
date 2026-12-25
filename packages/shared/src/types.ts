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
  brand: { slug: string; name: string; tagline: string; category: Category; palette: number };
};
export type Page<T> = { items: T[]; next: string | null };
export type Brand = Offer["brand"] & { id: string; story: string; websiteUrl: string };
export type Conversion = { id: string; brandName: string; brandSlug: string; amountPaise: number; rewardPaise: number; role: "buyer" | "sharer"; status: "pending" | "confirmed" | "reversed"; confirmAt: string; createdAt: string };
export type Payout = { id: string; amountPaise: number; upi: string; status: "requested" | "paid" | "failed"; createdAt: string };
export type Wallet = { pendingPaise: number; availablePaise: number; minPayoutPaise: number; conversions: Conversion[]; payouts: Payout[] };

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
export type Studio = {
  brand: (Brand & { status: "review" | "approved" | "suspended"; fundsPaise: number }) | null;
  offers: StudioOffer[];
  drops: StudioDrop[];
  daily: { day: string; clicks: number; orders: number; salesPaise: number }[];
};
export type AdminQueue = {
  brands: (Brand & { status: string; ownerEmail: string; fundsPaise: number })[];
  offers: { id: string; title: string; brandName: string; landingUrl: string; memberBps: number; publicBps: number; sharerBps: number; budgetPaise: number }[];
  payouts: (Payout & { email: string })[];
  drops: { id: string; brandName: string; offerTitle: string; bps: number; slots: number; startsAt: string; endsAt: string; fundsPaise: number; maxCostPaise: number }[];
  revenuePaise: number;
  deadDeliveries: number;
};
