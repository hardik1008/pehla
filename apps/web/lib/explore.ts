import { CATEGORIES, type Category } from "@cashvapas/shared";
export const SORTS = [["popular", "Most popular"], ["new", "Newest"], ["rate", "Highest cashback"]] as const;
export const GOODS_SORTS = [["new", "Newest"], ["price", "Lowest price"]] as const;
export const KINDS = [["startup", "Startups"], ["partner", "Big stores"], ["all", "Everyone"]] as const;
export const TYPES = [["", "Products and services"], ["product", "Products"], ["service", "Services"]] as const;
export const PRICES = [["", "Any price"], ["100", "Up to ₹100"], ["250", "Up to ₹250"], ["500", "Up to ₹500"], ["1000", "Up to ₹1,000"]] as const;
/** `view` says what the results are. The last three only matter for products. */
export type Filters = { q: string; category?: Category; campus?: string; view: "stores" | "products"; sort: (typeof SORTS)[number][0] | "price"; from: (typeof KINDS)[number][0]; type: (typeof TYPES)[number][0]; price: (typeof PRICES)[number][0]; all: boolean };
type Raw = Record<string, string | string[] | undefined>;
const oneOf = <T extends string>(list: readonly (readonly [T, string])[], v: unknown) => list.find(([id]) => id === v)?.[0];
/** Reads the address bar. Anything we don't know falls back to the usual view. */
export function readFilters(s: Raw): Filters {
  const text = (k: string) => (typeof s[k] === "string" ? s[k].trim().slice(0, 60) : ""), q = text("q"), view = s.view === "products" ? "products" : "stores";
  // A search looks everywhere unless told otherwise.
  return { q, category: CATEGORIES.find((c) => c.id === s.category)?.id, campus: text("campus") || undefined, view, sort: view === "products" ? oneOf(GOODS_SORTS, s.sort) ?? "new" : oneOf(SORTS, s.sort) ?? "popular", from: oneOf(KINDS, s.from) ?? (q ? "all" : "startup"), type: oneOf(TYPES, s.type) ?? "", price: oneOf(PRICES, s.price) ?? "", all: s.all === "1" || (s.all as unknown) === true };
}
/** The address for a view, leaving out whatever is already the usual. */
export function exploreUrl(s: Raw | Partial<Filters>) {
  const f = readFilters(s as Raw), p = new URLSearchParams(), goods = f.view === "products";
  if (f.q) p.set("q", f.q); if (goods) p.set("view", "products"); if (f.category) p.set("category", f.category); if (f.campus) p.set("campus", f.campus); if (f.sort !== (goods ? "new" : "popular")) p.set("sort", f.sort);
  if (goods) { if (f.type) p.set("type", f.type); if (f.price) p.set("price", f.price); if (f.all) p.set("all", "1"); } else if (f.from !== (f.q ? "all" : "startup")) p.set("from", f.from);
  return p.size ? `/explore?${p}` : "/explore";
}
