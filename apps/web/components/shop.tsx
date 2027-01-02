"use client";
import type { Reward, Visit } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useUser } from "@cashvapas/web-ui/user";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Leave } from "./leave";
/** Going from us to the store. Signs them in first, because a visit without a person can't earn anything. */
export function useShop({ offerId, productId, name, reward: r, partner, sharedBy }: { offerId: string; productId?: string; name: string; reward: Reward; partner: boolean; sharedBy?: string }) {
  const { who } = useUser(), router = useRouter(), path = usePathname(), [busy, setBusy] = useState(false), [msg, setMsg] = useState(""), [visit, setVisit] = useState<Visit>();
  async function shop() {
    if (busy) return;
    setBusy(true); setMsg("");
    try { if (r !== "none" && !(await who())) return router.push(`/login?next=${encodeURIComponent(path + (sharedBy ? `?r=${encodeURIComponent(sharedBy)}` : ""))}`); const v = await api.click(offerId, sharedBy, productId); if (r === "none") location.assign(v.url); else setVisit(v); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }
  return { shop, busy, msg, setMsg, leave: visit && <Leave name={name} visit={visit} reward={r} partner={partner} close={() => setVisit(undefined)} /> };
}
