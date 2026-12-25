"use client";
import { useSaved } from "./saved";
export function Save({ slug, name }: { slug: string; name: string }) {
  const { saved, save } = useSaved(), on = saved.has(slug);
  return <button type="button" className="save" aria-pressed={on} aria-label={`Save ${name}`} onClick={() => save(slug)}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden><path d="M12 20.3S3.5 15.4 3.5 9.2C3.5 6.5 5.6 4.5 8 4.5c1.7 0 3.2.9 4 2.4.8-1.5 2.3-2.4 4-2.4 2.4 0 4.500 2 4.500 4.700 0 6.200-8.500 11.100-8.500 11.100z" /></svg></button>;
}
