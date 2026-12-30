import { createHmac } from "node:crypto";
import { z } from "zod";
import { same } from "../crypto";

/** What any store message boils down to. The rest of the engine only knows these four. `at` is when the store last changed the order, if it says. */
export type StoreEvent =
  | { type: "order"; click: string | null; orderId: string; amountPaise: number; at?: string }
  | { type: "refund"; orderId: string; refundId: string; amountPaise: number; soFar?: boolean; at?: string }
  | { type: "cancel"; orderId: string; at?: string }
  | { type: "ignore"; reason: string; orderId?: string };
export type Incoming = { headers: Record<string, unknown>; raw: string; query: Record<string, string> };
export type Settings = Record<string, any>;
export type Step = "link" | "order" | "repeat" | "return";
export type Adapter = {
  name: string;
  /** What must be seen working before shoppers are sent there. */
  steps: Step[];
  /** Does the store's page have to receive our click id in the address? */
  checksLink: boolean;
  settings: z.ZodType<Settings>;
  link(landing: string, click: { id: string; code: string | null }, s: Settings): string;
  /** Must be true before anything in the message is believed. */
  verify?(m: Incoming, secret: string): boolean;
  read?(m: Incoming, s: Settings): StoreEvent;
};
const hmac64 = (m: Incoming, header: string, secret: string) => same(Buffer.from(String(m.headers[header] ?? "")), Buffer.from(createHmac("sha256", secret).update(m.raw).digest("base64")));
const paise = (v: unknown) => { const n = typeof v === "number" ? v : typeof v === "string" && /^\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : NaN; return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const inUrl = (s: unknown) => typeof s === "string" ? s.match(new RegExp(`[?&]cashvapas_click=(${UUID})(?![0-9a-f])`, "i"))?.[1]?.toLowerCase() ?? null : null;
const plain = (s: unknown) => typeof s === "string" && new RegExp(`^${UUID}$`, "i").test(s.trim()) ? s.trim().toLowerCase() : null;
const withClick = (landing: string, c: { id: string }) => {
  const u = new URL(landing);
  u.searchParams.set("cashvapas_click", c.id);
  for (const [k, v] of [["utm_source", "cashvapas"], ["utm_medium", "cashback"]] as const) if (!u.searchParams.has(k)) u.searchParams.set(k, v);
  return u.toString();
};
/** Takes other people's partner IDs and tracking off a product link. */
export const withoutTags = (link: string) => {
  const u = new URL(link);
  for (const k of [...u.searchParams.keys()]) if (/^(tag|ascsubtag|linkcode|linkid|creative|creativeasin|camp|ref_|affid|affextparam\d|affiliate_id|aff_id|cmpid|gclid|fbclid|utm_\w+)$/i.test(k)) u.searchParams.delete(k);
  return u.toString();
};
/** Can this store count a sale that starts on a product page, not just on its front page? */
export const deepLinks = (method: string, s: Settings) => method === "tag" || (method === "network" && String(s.template).includes("{url}"));
const none = z.object({}).strip();
const label = (what: string) => z.string().trim().regex(/^[\w.-]{1,40}$/, `Enter the ${what} name exactly as the network writes it.`);

export const ADAPTERS = {
  api: { name: "My own website", steps: ["link", "order", "repeat", "return"], checksLink: true, settings: none, link: withClick }, // signed calls, see routes/brand-api.ts

  shopify: {
    name: "Shopify", steps: ["link", "order", "return"], checksLink: true, settings: none, link: withClick,
    verify: (m, secret) => hmac64(m, "x-shopify-hmac-sha256", secret),
    read(m) {
      const o = JSON.parse(m.raw), topic = String(m.headers["x-shopify-topic"]);
      if (topic === "refunds/create") {
        // Goods only: delivery never earned cashback, so refunding it takes none back.
        const amount = (o.refund_line_items ?? []).reduce((n: number, l: any) => n + paise(l.subtotal), 0);
        return amount > 0 ? { type: "refund", orderId: String(o.order_id), refundId: String(o.id), amountPaise: amount } : { type: "ignore", reason: "This refund has no products in it.", orderId: String(o.order_id) };
      }
      const orderId = String(o.id);
      if (topic === "orders/cancelled") return { type: "cancel", orderId };
      if (topic !== "orders/paid") return { type: "ignore", reason: `We don’t use ${topic}.`, orderId };
      if (o.currency !== "INR") return { type: "ignore", reason: "Only orders in rupees earn cashback.", orderId };
      const attr = (o.note_attributes ?? []).find((a: any) => a.name === "cashvapas_click")?.value;
      return { type: "order", orderId, amountPaise: paise(o.subtotal_price), click: plain(attr) ?? inUrl(o.landing_site) };
    },
  },

  woocommerce: {
    name: "WooCommerce", steps: ["link", "order", "return"], checksLink: true, settings: none, link: withClick,
    verify: (m, secret) => hmac64(m, "x-wc-webhook-signature", secret),
    read(m) {
      const o = JSON.parse(m.raw), orderId = String(o.id);
      if (!/^order\./.test(String(m.headers["x-wc-webhook-topic"]))) return { type: "ignore", reason: "We only use order updates.", orderId };
      const at = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(o.date_modified_gmt) ? `${o.date_modified_gmt}Z` : undefined;
      // A failed payment can be tried again. The times tell which message is newer.
      if (["cancelled", "refunded", "failed", "trash"].includes(o.status)) return { type: "cancel", orderId, at };
      // WooCommerce sends the whole order again with every refund listed, each with a negative total. Adding them up means a lost message can’t hide one.
      const refunds = (o.refunds ?? []) as any[];
      if (refunds.length && ["processing", "completed"].includes(o.status)) return { type: "refund", orderId, refundId: refunds.map((r) => r.id).sort().join("+").slice(0, 200), amountPaise: refunds.reduce((n, r) => n + paise(String(r.total).replace("-", "")), 0), soFar: true, at };
      if (!["processing", "completed"].includes(o.status)) return { type: "ignore", reason: `The order is still ${o.status}.`, orderId };
      if (o.currency !== "INR") return { type: "ignore", reason: "Only orders in rupees earn cashback.", orderId };
      const meta = (k: string) => (o.meta_data ?? []).find((x: any) => x.key === k)?.value;
      return { type: "order", orderId, amountPaise: paise(o.total) - (paise(o.shipping_total) || 0) - (paise(o.shipping_tax) || 0), click: plain(meta("cashvapas_click") ?? meta("_cashvapas_click")) ?? inUrl(meta("_wc_order_attribution_session_entry")), at };
    },
  },

  network: {
    name: "Affiliate network", steps: ["order"], checksLink: false,
    settings: z.object({
      template: z.url({ protocol: /^https$/, error: "Enter the network’s tracking link, starting with https://" }).max(1000).refine((s) => s.includes("{click}"), "Put {click} where the network expects your sub ID.").refine((s) => !new URL(s).host.includes("{"), "The website part of the link can’t change."),
      click: label("sub ID").default("click"), order: label("order ID").default("order"), amount: label("sale amount").default("amount"), status: label("status").default("status"),
    }),
    link: (landing, c, s) => s.template.replaceAll("{click}", c.id).replaceAll("{url}", encodeURIComponent(landing)),
    verify: (m, secret) => same(Buffer.from(m.query.token ?? ""), Buffer.from(secret)), // networks can only put a password in the address
    read(m, s) {
      const p = m.query, orderId = (p[s.order] ?? "").slice(0, 100), status = (p[s.status] ?? "approved").toLowerCase();
      if (!orderId) return { type: "ignore", reason: `The network didn’t send “${s.order}”.` };
      if (/^(rejected|declined|cancelled|canceled|reversed|invalid)$/.test(status)) return { type: "cancel", orderId };
      if (!/^(pending|approved|confirmed|paid|valid|success)$/.test(status)) return { type: "ignore", reason: `We don’t know the status “${status.slice(0, 30)}”.`, orderId };
      return { type: "order", orderId, amountPaise: paise(p[s.amount]), click: plain(p[s.click]) };
    },
  },

  // A programme such as Amazon's: our ID goes in the link, and sales show only in its own reports, so shoppers get nothing back.
  tag: {
    name: "Partner ID in the link", steps: [], checksLink: false,
    settings: z.object({ param: label("ID").default("tag"), value: z.string().trim().regex(/^[\w-]{3,60}$/, "Enter your partner ID exactly as the store shows it.") }),
    link: (landing, _c, s) => { const u = new URL(landing); u.searchParams.set(s.param, s.value); return u.toString(); },
  },

  manual: {
    name: "Instagram or WhatsApp", steps: ["order"], checksLink: false,
    settings: z.discriminatedUnion("channel", [
      z.object({ channel: z.literal("whatsapp"), handle: z.string().transform((s) => s.replace(/\D/g, "").replace(/^(?:91)?(?=[6-9]\d{9}$)/, "91")).pipe(z.string().regex(/^91[6-9]\d{9}$/, "Enter a 10-digit WhatsApp number.")) }),
      z.object({ channel: z.literal("instagram"), handle: z.string().trim().transform((s) => s.replace(/^@/, "")).pipe(z.string().regex(/^[\w.]{1,30}$/, "Enter your Instagram username.")) }),
    ], { error: "Choose Instagram or WhatsApp." }),
    link: (_landing, c, s) => s.channel === "whatsapp" ? `https://wa.me/${s.handle}?text=${encodeURIComponent(`Hi! I found you on Cashvapas. My code is ${c.code}.`)}` : `https://ig.me/m/${s.handle}`,
  },
} satisfies Record<string, Adapter>;
export type Method = keyof typeof ADAPTERS;
export const adapter = (m: string): Adapter => ADAPTERS[m as Method];
export const landingWarning = inUrl;

/** Looks at a store's home page and says how it should connect. */
export function detect(url: string, page: { headers: Record<string, unknown>; body: string } | null): Method {
  const host = new URL(url).hostname;
  if (/(^|\.)(instagram\.com|wa\.me|whatsapp\.com)$/.test(host)) return "manual";
  if (!page) return "api";
  if (/(^|\.)myshopify\.com$/.test(host) || Object.keys(page.headers).some((h) => /^x-shopify|^x-shopid|^x-sorting-hat/.test(h)) || /cdn\.shopify\.com|Shopify\.shop\s*=/.test(page.body)) return "shopify";
  if (/wp-content\/plugins\/woocommerce|woocommerce-page|"woocommerce/.test(page.body)) return "woocommerce";
  return "api";
}
