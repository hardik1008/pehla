"use client";
import type { AdminReview } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useCallback, useEffect, useState } from "react";
import { useAsk } from "@/components/ask";
import { day } from "@/components/bits";
import { useDesk } from "@/components/shell";
export default function Reviews() {
  const { busy, run } = useDesk(), ask = useAsk(), [list, setList] = useState<AdminReview[]>(), load = useCallback(() => api.adminReviews().then((r) => setList(r.reviews), () => setList([])), []);
  useEffect(() => { load(); }, [load]);
  const hide = async (r: AdminReview) => { if (await ask({ title: "Remove this review?", about: "Remove abuse, spam or private details. Don’t remove a review only because it’s negative. This can’t be undone.", yes: "Remove" })) run(async () => { await api.adminHideReview(r.id); await load(); }); };
  return <><h1>Product reviews</h1><p className="lead">Only real buyers can write these.</p>{!list ? <p aria-busy>Loading…</p> : list.length ? <ul className="rows">{list.map((r) => <li key={r.id}><div><b>{r.brandName}, {r.rating} out of 5</b>{r.body && <p>{r.body}</p>}{r.reply && <span>They replied: {r.reply}</span>}<span>{day(r.createdAt)}</span></div>{r.hidden ? <span className="tag">Removed</span> : <button className="btn small ghost" disabled={busy} onClick={() => hide(r)}>Remove</button>}</li>)}</ul> : <p>No reviews yet.</p>}</>;
}
