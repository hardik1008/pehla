import type { StaffLevel } from "./access";
import type { Reward } from "./money";
export const CATEGORIES = [
  { id: "food", name: "Food & drink" }, { id: "fashion", name: "Fashion" },
  { id: "beauty", name: "Beauty" }, { id: "tech", name: "Tech" },
  { id: "learning", name: "Learning" }, { id: "home", name: "Home" },
  { id: "events", name: "Events" }, { id: "fitness", name: "Fitness" },
] as const;
export type Category = (typeof CATEGORIES)[number]["id"];

export type User = { id: string; email: string | null; phone: string | null; whatsapp: boolean; name: string; role: "user" | "admin"; /** Their role on the Cashvapas team. */ staff: StaffLevel | null; isMember: boolean; refCode: string };
export type Offer = {
  id: string; title: string; details: string; publicBps: number; memberBps: number; sharerBps: number;
  orderCapPaise: number; holdDays: number; endsAt: string | null; coupon: string | null;
  /** Smaller bills earn nothing. */ minOrderPaise: number; /** A fixed reward instead of a percentage. */ flatPaise: number | null; /** Empty means everything they sell. */ productIds: string[]; /** Goes up by one each time the terms change. */ version: number;
  brand: { slug: string; name: string; tagline: string; category: Category; palette: number; photo: string | null; customers: number; rating: number | null; ratings: number; partner: boolean; reward: Reward };
};
export type Page<T> = { items: T[]; next: string | null; sponsored?: T[] };
export type Campus = { slug: string; name: string; city: string; startups: number };
export type AdminCampus = Campus & { id: string; domains: string[]; people: number };
export type Brand = Offer["brand"] & { id: string; story: string; websiteUrl: string; photos: string[]; traction: boolean; campus: string | null };
/** Monday to Sunday. Null is closed. */
export type Hours = ([string, string] | null)[];
export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const SELLS = [{ id: "online", name: "Online" }, { id: "chat", name: "In chats" }, { id: "person", name: "In person" }] as const;
export type Sells = (typeof SELLS)[number]["id"];
/** How to find and reach a startup. Only what its owner chose to show. */
export type Contact = { sells: Sells[]; phone: string | null; whatsapp: string | null; instagram: string | null; contactEmail: string | null; serviceArea: string; hours: Hours | null };
export type BrandPlace = { name: string; address: string; hours: Hours | null; openNow: boolean | null };
export type Review = { id: string; rating: number; body: string; reply: string | null; createdAt: string; number: number };
/** What our team looks at before it vouches for something. Shoppers see exactly these words, and only for what was really checked. */
export const BRAND_CHECKS = [
  { id: "person", name: "We know who runs it", about: "We spoke to the founder and saw their student or photo ID." },
  { id: "product", name: "We’ve seen what it sells", about: "We saw or tried the product or service ourselves." },
  { id: "contact", name: "Its shop or number works", about: "We opened the website, or got an answer on the number or account." },
  { id: "payee", name: "Money reaches the founder", about: "We paid a small amount to the UPI ID or bank account and the founder confirmed it." },
] as const;
export type BrandCheck = (typeof BRAND_CHECKS)[number]["id"];
export type BrandPage = { brand: Brand; offers: Offer[]; reviews: Review[]; products: Product[]; contact: Contact & { openNow: boolean | null }; places: BrandPlace[]; checks: { item: BrandCheck; checkedAt: string }[] };
/** Without an offer there is no cashback on it right now. Without a price, shoppers ask the seller. */
export type ProductKind = "product" | "service" | "event";
export type Product = { id: string; name: string; about: string; kind: ProductKind; /** Its heading on a menu. */ section: string; /** Events only. */ startsAt: string | null; venue: string; pricePaise: number | null; photo: string | null; available: boolean; /** It has its own page on the seller's site. */ link: boolean; brand: Offer["brand"]; offer: { id: string; publicBps: number; memberBps: number; orderCapPaise: number; minOrderPaise: number; flatPaise: number | null } | null };
export type StudioProduct = { id: string; name: string; about: string; kind: ProductKind; section: string; startsAt: string | null; venue: string; state: "draft" | "published" | "archived"; pricePaise: number | null; photo: string | null; url: string | null; available: boolean; /** Our team took it down, and why. */ hiddenReason: string | null };
export type AdminBrandProfile = { asked: { name?: string; websiteUrl?: string } | null; askedAt: string | null; statusReason: string | null; statusAt: string | null; checks: { item: BrandCheck; note: string; checkedAt: string; by: string | null }[]; products: StudioProduct[]; /** Every decision about it, newest first. */ history: { at: string; who: string | null; action: string; reason: string | null }[]; contact: Contact; category: string; campus: string | null; listing: Listing };
export type Listing = "draft" | "published" | "archived";
export type StudioCustomers = { total: number; repeat: number; customers: { number: number; orders: number; spentPaise: number; firstAt: string; lastAt: string }[]; next: number | null };
/** `kind` is the first word of the ledger reference: order, reverse, refund, correct, topup, fund, takeback, promo, takeout. */
export type Statement = { month: string; brand: string; since: string; openingPaise: number; closingPaise: number; /** Our fees on orders that can't be returned any more. */ finalFeesPaise: number; lines: { at: string; kind: string; paise: number; feePaise: number; ref: string | null }[] };
export type Profile = { campus: string | null; since: string; orders: number; waiting: number; startups: number; saved: number; reviews: number; tickets: number; answered: number };
export type Sharing = { visits: number; orders: number; pendingPaise: number; earnedPaise: number; startups: { brand: Offer["brand"]; open: boolean; visits: number; orders: number; undone: number; pendingPaise: number; earnedPaise: number; sharerBps: number | null }[] };
export const TICKET_TOPICS = [{ id: "order", name: "An order or cashback" }, { id: "withdrawal", name: "A withdrawal" }, { id: "account", name: "My account" }, { id: "selling", name: "Selling on Cashvapas" }, { id: "appeal", name: "Look at a decision again" }, { id: "other", name: "Something else" }] as const;
export type TicketTopic = (typeof TICKET_TOPICS)[number]["id"];
export type Ticket = { id: string; topic: TicketTopic; status: "open" | "answered" | "closed"; createdAt: string; updatedAt: string; about: string | null; last: string; messages?: { id: string; fromTeam: boolean; body: string; at: string }[] };
/** How a message or a dispute ended. Kept with it, so the same problem can be counted later. */
export const TICKET_OUTCOMES = { answered: "Question answered", fixed: "We fixed it", seller_refunded: "The seller paid them back", not_upheld: "We checked, and it was right", no_reply: "They stopped replying", duplicate: "Same as another message" } as const;
export type TicketOutcome = keyof typeof TICKET_OUTCOMES;
export const DECISION_CODES = { payment_seen: "We saw proof of payment", seller_agrees: "The seller agrees", seller_silent: "The seller never answered", right_amount: "The amount was wrong", no_payment: "No proof of payment", wrong_seller: "It was for another seller", returned: "It was returned", duplicate: "Already counted", suspicious: "It looks made up" } as const;
export type DecisionCode = keyof typeof DECISION_CODES;
export const YES_CODES = ["payment_seen", "seller_agrees", "seller_silent", "right_amount"] as const;
export type AdminTicket = Ticket & { /** Whoever on the team is dealing with it. */ owner: string | null; mine: boolean; outcome: TicketOutcome | null; resolution: string | null; notes?: { id: string; by: string | null; body: string; at: string }[]; from: string; brand: string | null; userId: string; /** For its history under Orders. */ orderId: string | null };
export type AdminOrderRow = { id: string; brandName: string; ref: string | null; who: string | null; amountPaise: number | null; sale: "pending" | "confirmed" | "reversed" | null; stall: string | null; report: string | null; atStall: boolean; at: string };
export type AdminOrder = { id: string; brandId: string; brandName: string; suspended: boolean; owner: string | null; who: string | null; userId: string | null; code: string | null; at: string; shared: boolean; rates: { userBps: number; sharerBps: number; feeBps: number; orderCapPaise: number; holdDays: number; minOrderPaise: number; flatPaise: number | null; /** Which version of the offer they saw. Empty for visits from before versions were kept. */ version: number | null };
  stall: { id: string; place: string; startedBy: string | null; items: BillItem[]; status: string; payment: string; handover: string; method: string | null; paymentRef: string | null; amountPaise: number; offeredPaise: number | null; reason: string | null; expiresAt: string } | null;
  sales: { id: string; orderRef: string; amountPaise: number; refundedPaise: number; cashbackPaise: number; sharerPaise: number; feePaise: number; status: "pending" | "confirmed" | "reversed"; source: string; confirmAt: string; checkedAt: string | null; createdAt: string }[];
  reports: { id: string; orderRef: string; amountPaise: number; status: string; reason: string | null; note: string | null; paymentRef: string | null; unanswered: boolean; decideBy: string; createdAt: string; decidedAt: string | null }[];
  steps: { at: string; what: string; by: string | null; role: "customer" | "seller" | "team" | "system"; data: Record<string, any> | null }[] };
export type Traction = { brand: Offer["brand"]; orders: number; salesPaise: number; buyers: number; repeatBuyers: number; automatic: number; /** Still inside the return window, so not counted above. */ waiting: number; since: string | null; months: { month: string; orders: number; newCustomers: number }[] };
export type Backed = { backed: { brand: Offer["brand"]; number: number; since: string; orders: number; review: { rating: number; body: string } | null }[]; saved: { brand: Offer["brand"]; publicBps: number | null }[] };
export type Visits = { visits: { clickId: string; brandName: string; brandSlug: string; /** Set when the shop sells in chats: what they gave the seller. */ code: string | null; at: string }[]; reports: { id: string; brandName: string; orderRef: string; amountPaise: number; status: "open" | "approved" | "declined" | "escalated" | "closed"; auto: boolean; reason: string | null; decideBy: string; createdAt: string }[] };
export type ConnectMethod = "api" | "shopify" | "woocommerce" | "network" | "manual" | "tag";
export type Connection = { method: ConnectMethod; status: "setup" | "live" | "failing"; problem: string | null; settings: Record<string, string>; testCode: string | null; testStarted: boolean; lastOrderAt: string | null; endpoint: string | null; steps: { id: "link" | "order" | "repeat" | "return"; done: boolean; note: string | null }[]; log: { id: string; source: string; outcome: "recorded" | "repeat" | "returned" | "test" | "ignored" | "rejected"; orderRef: string | null; reason: string | null; at: string }[] };
export type StudioOrders = { next: number | null; orders: { id: string; orderRef: string; amountPaise: number; refundedPaise: number; /** Only owners see what an order cost. */ costPaise: number | null; /** Who entered it, for owners. */ by: string | null; status: "pending" | "confirmed" | "reversed"; source: string; createdAt: string; confirmAt: string; number: number | null; /** Set for a sale made by scanning a code. */ placeOrderId: string | null; place: string | null }[]; missing: { id: string; orderRef: string; amountPaise: number; decideBy: string; createdAt: string; clickedAt: string; chat: boolean; /** From a scanned code. Our team decides these if nobody answers. */ atStall: boolean; paymentRef: string | null }[] };
export type BillItem = { id: number; name: string; pricePaise: number; qty: number; /** How many the customer has so far. */ handed: number };
/** An order made by scanning a code at a stall. Order, payment, handover and cashback are four separate facts. */
export type PlaceOrder = {
  id: string; code: string; place: string; amountPaise: number; /** The seller's amount, waiting for the customer to agree. */ offeredPaise: number | null;
  status: "waiting" | "accepted" | "declined" | "cancelled" | "expired";
  /** "claimed" is only the customer's word. Never show it as paid. */
  payment: "none" | "claimed" | "received" | "checking" | "returned";
  handover: "none" | "part" | "done" | "returned"; refundedPaise: number; items: BillItem[]; startedBySeller: boolean;
  method: "cash" | "upi" | null; paymentRef: string | null; reason: string | null; createdAt: string; expiresAt: string;
  /** With "none", `paise` is what they would get if the seller confirms. */
  cashback: { status: "none" | "pending" | "confirmed" | "reversed"; paise: number; unlocksAt: string | null };
  report: "open" | "approved" | "declined" | "escalated" | "closed" | null;
  can: { confirm: boolean; cancel: boolean; agree: boolean; report: boolean; return: boolean; /** Paid for, and some of it still to hand over. */ hand: boolean };
};
export type MyPlaceOrder = PlaceOrder & { brandName: string; brandSlug: string };
export type StudioPlaceOrders = { orders: (Omit<PlaceOrder, "cashback"> & { /** Their customer number, never a name. */ customer: number | null; /** A sale like this to the same person in the last day. */ similar: boolean; /** Owners only. */ costPaise: number | null; by: string | null })[] };
export type StudioPlace = { id: string; name: string; code: string; active: boolean; createdAt: string; orders: number; address: string; hours: Hours | null; /** Shown on their page. */ listed: boolean; codeAt: string; /** How many codes were replaced before this one. */ oldCodes: number };
export type BillGood = { id: string; name: string; pricePaise: number; section: string; photo: string | null };
export type BillOffer = { id: string; title: string; details: string; publicBps: number; memberBps: number; orderCapPaise: number; holdDays: number; minOrderPaise: number; flatPaise: number | null; productIds: string[]; version: number };
/** A sale the seller typed in, seen by the customer before they say yes. */
export type BillPage = { brand: Offer["brand"]; /** Null when the offer closed in the meantime. */ offer: BillOffer | null; amountPaise: number; items: { productId: string; name: string; pricePaise: number; qty: number }[]; expiresAt: string; orderId: string | null };
export type StudioBill = { status: "open" | "approved" | "cancelled" | "expired"; amountPaise: number; expiresAt: string; orderId: string | null; code: string | null };
export type PlacePage = { place: string; brand: Offer["brand"]; /** Empty means there is no cashback here right now. */ offers: BillOffer[]; /** What they sell, with prices. */ items: BillGood[]; /** Customers pick from the list and can’t type an amount. */ itemsOnly: boolean; waitingId: string | null; /** They hold a drop place here, and should use that code instead. */ holdingDrop: boolean };
export type Business = { orders: number; salesPaise: number; cashbackPaise: number; feesPaise: number; buyers: number; tracked: number; repeatBuyers: number; buyersEver: number; storesLive: number; storesFailing: number; people: number; weeks: { week: string; salesPaise: number; buyers: number }[] };
export type Conversion = { id: string; brandName: string; brandSlug: string; amountPaise: number; rewardPaise: number; role: "buyer" | "sharer"; status: "pending" | "confirmed" | "reversed"; confirmAt: string; createdAt: string; clickedAt: string; refundedPaise: number; orderRef: string; /** A chat seller typed it in, so the shopper may ask us to check it. */ canDispute: boolean; checking: boolean; /** The return window has passed, but the startup's money isn't free yet. */ late: boolean; /** Our team suspended the startup, so its cashback waits. */ held: boolean; reward: Reward; partner: boolean; /** Set when they bought at a stall by scanning a code. */ placeOrderId: string | null; /** Paid for, but not handed over yet, so it can’t unlock. */ notHanded: boolean };
/** One purchase, however it was made. Each fact is read from where it’s decided. */
export type MyOrder = { id: string; brandName: string; brandSlug: string; channel: "website" | "store" | "chat" | "stall" | "assisted"; ref: string; amountPaise: number; refundedPaise: number; order: string; payment: string; handover: string; reward: "none" | Conversion["status"]; cashbackPaise: number; rewardKind: Reward; confirmAt: string | null; /** Our team is checking it. */ checking: boolean; stallId: string | null; at: string };
export type Payout = { id: string; amountPaise: number; upi: string; status: "requested" | "paid" | "failed"; createdAt: string };
/** Why a person looks at a withdrawal before it's sent. */
export const PAYOUT_FLAGS = { shared_upi: "Another account uses this UPI ID", large: "Large amount for one day", returns: "Half or more of their orders were returned", reports: "Three or more missing orders were approved without the store’s answer", sharing: "Sharing rewards come from only one or two people", new_account: "The account is less than a week old", blocked: "This account was blocked" } as const;
export type PayoutFlag = keyof typeof PAYOUT_FLAGS;
export type Topup = { id: string; amountPaise: number; status: "open" | "paid"; returnedPaise: number; createdAt: string };
/** Money a startup can take back out. `freshPaise` came in online too recently to leave yet. */
export type Takeouts = { sparePaise: number; freshPaise: number; holdDays: number; takeouts: { id: string; amountPaise: number; upi: string; status: "requested" | "paid" | "failed"; createdAt: string }[] };
export type Growth = {
  months: { month: string; orders: number; buyers: number; newBuyers: number; salesPaise: number; feesPaise: number; sponsoredPaise: number; costPaise: number }[];
  /** `back[0]` is how many of them bought again the month after their first order. */
  cohorts: { month: string; size: number; back: number[] }[];
  ripeBuyers: number; cameBack: number; orders: number; tracked: number; selling: number; paidOnce: number; paidAgain: number;
  campuses: { name: string; people: number; buyers: number; salesPaise: number }[];
};
export type Wallet = { pendingPaise: number; availablePaise: number; earnedPaise: number; /** Sent to them, or swapped for gift cards. */ redeemedPaise: number; /** On orders our team is checking. */ disputedPaise: number; /** Taken back when orders were returned. */ reversedPaise: number; minPayoutPaise: number; conversions: Conversion[]; payouts: Payout[]; points: { pendingPaise: number; availablePaise: number; gifts: GiftCard[] } };
export type GiftCard = { id: string; shop: string; amountPaise: number; status: "requested" | "sent" | "failed"; createdAt: string };

export type Drop = { id: string; offerId: string; title: string; bps: number; publicBps: number; memberBps: number; slots: number; left: number; startsAt: string; endsAt: string; orderCapPaise: number; holdMinutes: number; brand: Offer["brand"] };
export type Drops = { items: Drop[]; now: string };
export type MyDrops = { reminders: string[]; claims: { dropId: string; status: "held" | "ordered"; expiresAt: string }[] };
export type Notifications = { items: { id: string; title: string; body: string; href: string; unread: boolean; createdAt: string; topic: PushTopic | "other" }[]; unread: number };
export const PUSH_TOPICS = [
  { id: "cashback", name: "Cashback", about: "Tracked, unlocked or cancelled" }, { id: "payouts", name: "Withdrawals", about: "Paid or failed" },
  { id: "drops", name: "Drops", about: "Ten minutes before the ones you picked" }, { id: "selling", name: "Your startup", about: "First order and low funds" },
] as const;
export type PushTopic = (typeof PUSH_TOPICS)[number]["id"];
export type PushSettings = { publicKey: string | null; muted: PushTopic[] };
export type Security = { passkeys: { id: string; name: string; createdAt: string; usedAt: string | null }[]; sessions: { id: string; label: string; createdAt: string; seenAt: string; current: boolean }[]; whatsappReady: boolean };
export type StudioDrop = { id: string; offerTitle: string; bps: number; slots: number; taken: number; orders: number; reminders: number; startsAt: string; endsAt: string; status: "review" | "approved" | "rejected" | "cancelled"; reason: string | null };

export type StudioOffer = Omit<Offer, "brand"> & { status: "draft" | "review" | "live" | "paused" | "rejected" | "archived"; startsAt: string | null; /** Why our team said no. */ reason: string | null; landingUrl: string; budgetPaise: number; spentPaise: number; clicks: number; orders: number; salesPaise: number };
export type StudioBrand = Brand & { status: "review" | "changes" | "approved" | "rejected" | "suspended"; statusAt: string | null; listing: Listing; contact: Contact; billBy: "any" | "items"; fundsPaise: number; statusReason: string | null; /** A new name or website, waiting for our team. */ asked: { name?: string; websiteUrl?: string } | null };
export type Studio = {
  brand: StudioBrand | null;
  /** Set instead of `brand` for someone who works at a startup they don’t own. They only enter and look up sales. */
  workplace: { name: string; slug: string; manual: boolean } | null;
  invites: { id: string; brandName: string }[];
  /** Reports waiting for this founder's answer. */
  missing: number;
  /** Customers at a stall, waiting for someone to confirm their order. */
  waiting: number;
  offers: StudioOffer[];
  /** Shoppers can see at least one offer right now. */
  open: boolean;
  drops: StudioDrop[];
  promotions: { offerId: string; startsAt: string; endsAt: string; amountPaise: number }[];
  pricing: { feeBps: number; promoDayPaise: number; promoPlaces: number; topups: boolean };
  daily: { day: string; clicks: number; orders: number; salesPaise: number }[];
};
/** Something on sale elsewhere that the team picked. `store` is set when the same shop is here too, and `tracked` means the deal itself counts as a visit to it. */
export type Deal = { id: string; title: string; url: string; host: string; pricePaise: number | null; wasPaise: number | null; code: string | null; postedAt: string; endsAt: string | null; store: { slug: string; name: string; reward: Reward; bps: number; tracked: boolean } | null };
export type AdminDeals = {
  /** `link` says whether we could follow the link to the shop. Send `rev` back, so an edit in between isn't missed. */
  deals: (Deal & { body: string; link: "new" | "ok" | "unknown"; status: "review" | "live"; rev: number })[];
};
export type AdminQueue = {
  deals: number;
  gifts: { id: string; shop: string; amountPaise: number; createdAt: string; email: string }[];
  brands: (Brand & { status: string; ownerEmail: string | null; fundsPaise: number; kind: "startup" | "partner"; creditPaise: number; inApp: boolean; /** Partner stores only. */ publicBps: number | null; commissionBps: number | null; connection: "setup" | "live" | "failing" | null; problem: string | null })[];
  /** Messages nobody has answered, and money waiting for a person. */
  tickets: number; approvals: number;
  /** New names and websites that startups asked for. */
  changes: { id: string; name: string; websiteUrl: string; asked: { name?: string; websiteUrl?: string }; askedAt: string }[];
  /** Patterns nobody has looked at yet. */
  risks: number;
  missing: { owner: string | null; mine: boolean; /** For its history under Orders. */ orderId: string; atStall: boolean; /** The startup let the 72 hours pass. */ unanswered: boolean; id: string; brandName: string; orderRef: string; amountPaise: number; reason: string | null; createdAt: string; clickedAt: string; paymentRef: string | null; reports: number; /** Set when the shopper questions an order we already have. */ note: string | null; orderStatus: string | null; orderPaise: number | null }[];
  offers: { id: string; title: string; brandName: string; landingUrl: string; minOrderPaise: number; flatPaise: number | null; items: string[]; startsAt: string | null; details: string; memberBps: number; publicBps: number; sharerBps: number; budgetPaise: number }[];
  payouts: (Payout & { email: string; stage: "review" | "queued" | "sent" | "stuck"; flags: PayoutFlag[]; problem: string | null })[];
  payoutMode: "manual" | "auto" | "paused";
  alerts: { key: string; title: string; detail: string; times: number; firstAt: string; lastAt: string }[];
  drops: { id: string; brandName: string; offerTitle: string; bps: number; slots: number; startsAt: string; endsAt: string; fundsPaise: number; maxCostPaise: number }[];
  revenuePaise: number;
  deadDeliveries: number;
};
/** A large payment one person entered. Someone else on the team has to agree. */
export type AdminApproval = { id: string; kind: "brand.fund" | "payout.settle" | "takeout.settle"; amountPaise: number; reference: string; createdAt: string; by: string; mine: boolean; who: string | null };
export type BankDay = { day: string; payments: number; payouts: number; settledPaise: number; problems: { what: string; id: string }[]; checkedAt: string };
export type AdminMoney = { approvals: AdminApproval[]; secondPersonFromPaise: number; takeouts: { id: string; brandId: string; brandName: string; amountPaise: number; upi: string; createdAt: string; asked: boolean }[]; bankDays: BankDay[]; bankOn: boolean };
export type SystemState = { dbMs: number; dbBytes: number; connections: number; lateMessages: number; deadMessages: number; rejectedOrders: number; backupAt: string | null; /** Copied to another place, encrypted. */ offsiteAt: string | null; /** Last restored into a spare database with the books balancing. */ restoredAt: string | null; bankMatch: boolean; jobs: { name: string; at: string | null; late: boolean }[] };
export type SellerRecord = { orders: number; returned: number; refused: number; silent: number; overruled: number };
export type AdminTeam = { people: { id: string; email: string; level: StaffLevel; passkey: boolean; seenAt: string | null }[] };
export type BrandTeam = {
  /** No `joinedAt` means the invitation is still waiting. */
  people: { id: string; email: string; joinedAt: string | null }[];
  activity: { id: string; action: string; /** What changed, in the words it was saved with. */ data: Record<string, any>; at: string; who: string; orderRef: string | null; amountPaise: number | null; person: string | null }[];
};
export type AdminPerson = { id: string; email: string | null; phone: string | null; role: "user" | "admin"; isMember: boolean; createdAt: string; blockedAt: string | null; blockReason: string | null; availablePaise: number; pendingPaise: number; orders: number; returned: number; reports: number; brand: string | null };
/** What to look for. A flag says what was counted and never does anything by itself. */
export const RISK_RULES = {
  many_returns: { name: "Returns a lot", about: "Four or more orders in 30 days, and half or more were returned." },
  refused_reports: { name: "Reports we couldn’t confirm", about: "Three or more missing orders in 90 days that our team turned down." },
  shared_payee: { name: "Shares a UPI ID", about: "Three or more accounts withdraw to the same UPI ID." },
  sharing_ring: { name: "Sharing with one or two people", about: "Five or more shared orders in 30 days, all from one or two buyers." },
  quick_sales: { name: "Many sales in a day", about: "Five or more sales typed in by one seller for the same customer in 24 hours." },
  one_customer: { name: "Mostly one customer", about: "Ten or more typed-in sales in 30 days, and over half went to one customer." },
  new_accounts: { name: "Mostly new accounts", about: "Ten or more typed-in sales in 30 days, and most went to accounts less than a week old." },
  refuses_orders: { name: "Turns down many orders", about: "Ten or more bills in 30 days, and half or more were declined." },
} as const;
export type RiskRule = keyof typeof RISK_RULES;
export type AdminRisk = { flags: { id: string; rule: RiskRule; who: string; userId: string | null; brandId: string | null; detail: string; times: number; status: "open" | "cleared" | "acted"; note: string | null; decidedBy: string | null; decidedAt: string | null; firstAt: string; lastAt: string }[] };
export type AdminReview = { id: string; brandName: string; brandSlug: string; rating: number; body: string; reply: string | null; hidden: boolean; createdAt: string };
export type AuditEntry = { id: string; who: string | null; action: string; detail: Record<string, unknown> | null; at: string; what: string | null };
