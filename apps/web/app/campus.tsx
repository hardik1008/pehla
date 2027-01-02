"use client";
import type { Campus } from "@cashvapas/shared";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
/** Which campus the home page is about. Kept in this browser, so it's still chosen next time. */
export function CampusPick({ campuses, value }: { campuses: Campus[]; value?: string }) {
  const router = useRouter(), [busy, start] = useTransition();
  return <div className="campus" aria-busy={busy}><label htmlFor="mycampus">Your campus</label><select id="mycampus" defaultValue={value ?? ""} onChange={(e) => { const v = e.target.value; document.cookie = `campus=${encodeURIComponent(v)}; path=/; max-age=${v ? 31536000 : 0}; samesite=lax`; start(() => router.refresh()); }}>
    <option value="">Every campus</option>{campuses.map((c) => <option key={c.slug} value={c.slug}>{c.name}, {c.city}</option>)}</select></div>;
}
