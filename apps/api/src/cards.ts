import type { Offer } from "@cashvapas/shared";
/** The public summary of a brand, used wherever one is listed. */
export const brandCard = (r: any): Offer["brand"] => ({ slug: r.slug, name: r.name, tagline: r.tagline, category: r.category, palette: r.palette, photo: r.photos[0] ?? null, customers: r.customers,
  rating: r.rating_count >= 3 ? Math.round((r.rating_sum / r.rating_count) * 10) / 10 : null, ratings: r.rating_count, partner: r.kind === "partner", reward: r.reward });
