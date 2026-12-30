import type { Offer, Page } from "@cashvapas/shared";
// The feed is the same for everyone, so a short shared cache absorbs traffic spikes. Bounded so odd searches can't fill memory.
const cache = new Map<string, { until: number; value: Promise<Page<Offer>> }>();
export const clearFeedCache = () => cache.clear();
export function cached(key: string, load: () => Promise<Page<Offer>>) {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  if (cache.size >= 500) cache.delete(cache.keys().next().value!);
  const value = load();
  cache.set(key, { until: Date.now() + 15_000, value });
  value.catch(() => cache.delete(key));
  return value;
}
