import { CATEGORIES, type Category } from "@cashvapas/shared";
export const SORTS = [["popular", "Most popular"], ["new", "Newest"], ["rate", "Highest cashback"]] as const;
export const GOODS_SORTS = [["new", "Newest"], ["price", "Lowest price"]] as const;
export const KINDS = [["startup", "Startups"], ["partner", "Big stores"], ["all", "Everyone"]] as const;
export const TYPES = [["", "Products and services"], ["product", "Products"], ["service", "Services"], ["event", "Events"]] as const;
export const WAYS = [["", "Any way"], ["online", "Online"], ["chat", "In chats"], ["person", "In person"]] as const;
export const RATES = [["", "Any cashback"], ["5", "5% or more"], ["10", "10% or more"], ["20", "20% or more"]] as const;
export const PRICES = [["", "Any price"], ["100", "Up to ₹100"], ["250", "Up to ₹250"], ["500", "Up to ₹500"], ["1000", "Up to ₹1,000"]] as const;
/** `view` says what the results are. `type`, `price` and `all` only matter for products, and `sells`, `rate` and `open` for stores. */
export type Filters = { q: string; category?: Category; campus?: string; view: "stores" | "products"; sort: (typeof SORTS)[number][0] | "price"; from: (typeof KINDS)[number][0]; type: (typeof TYPES)[number][0]; price: (typeof PRICES)[number][0]; all: boolean; sells: (typeof WAYS)[number][0]; rate: (typeof RATES)[number][0]; /** Open right now, by the hours they wrote. */ open: boolean };
type Raw = Record<string, string | string[] | undefined>;
const oneOf = <T extends string>(list: readonly (readonly [T, string])[], v: unknown) => list.find(([id]) => id === v)?.[0];
/** Reads the address bar. Anything we don't know falls back to the usual view. */
export function readFilters(s: Raw): Filters {
  const text = (k: string) => (typeof s[k] === "string" ? s[k].trim().slice(0, 60) : ""), q = text("q"), view = s.view === "products" ? "products" : "stores";
  // A search looks everywhere unless told otherwise.
  return { q, category: CATEGORIES.find((c) => c.id === s.category)?.id, campus: text("campus") || undefined, view, sort: view === "products" ? oneOf(GOODS_SORTS, s.sort) ?? "new" : oneOf(SORTS, s.sort) ?? "popular", from: oneOf(KINDS, s.from) ?? (q ? "all" : "startup"), type: oneOf(TYPES, s.type) ?? "", price: oneOf(PRICES, s.price) ?? "", all: s.all === "1" || (s.all as unknown) === true, sells: oneOf(WAYS, s.sells) ?? "", rate: oneOf(RATES, s.rate) ?? "", open: s.open === "1" || (s.open as unknown) === true };
}
/** The address for a view, leaving out whatever is already the usual. */
export function exploreUrl(s: Raw | Partial<Filters>) {
  const f = readFilters(s as Raw), p = new URLSearchParams(), goods = f.view === "products";
  if (f.q) p.set("q", f.q); if (goods) p.set("view", "products"); if (f.category) p.set("category", f.category); if (f.campus) p.set("campus", f.campus); if (f.sort !== (goods ? "new" : "popular")) p.set("sort", f.sort);
  if (goods) { if (f.type) p.set("type", f.type); if (f.price) p.set("price", f.price); if (f.all) p.set("all", "1"); } else { if (f.from !== (f.q ? "all" : "startup")) p.set("from", f.from); if (f.sells) p.set("sells", f.sells); if (f.rate) p.set("rate", f.rate); if (f.open) p.set("open", "1"); }
  return p.size ? `/explore?${p}` : "/explore";
}
