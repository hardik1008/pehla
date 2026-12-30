"use client";
import { inr, type AuditEntry } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useEffect, useState } from "react";
import { when } from "@/components/bits";
const DID: Record<string, string> = { "brands.approved": "Approved a startup", "brands.suspended": "Suspended a store", "offers.live": "Approved an offer", "offers.rejected": "Rejected an offer", "drops.approved": "Approved a drop", "drops.rejected": "Rejected a drop", "drops.cancelled": "Cancelled a drop", "brand.fund": "Added funds", "payout.paid": "Marked a withdrawal paid", "payout.failed": "Returned a failed withdrawal", "partner.create": "Added a partner store", "partner.rates": "Changed a store’s rates", "gift.sent": "Sent a gift card", "gift.failed": "Returned gift card points", "review.hide": "Removed a review", "missing.approved": "Approved a missing order", "missing.closed": "Declined a missing order", "channel.on": "Turned on a deals channel", "channel.off": "Turned off a deals channel", "deal.added": "Added a deal", "deal.live": "Published a deal", "deal.rejected": "Rejected a deal", "deal.ended": "Took down a deal", "people.blocked": "Blocked someone", "people.unblocked": "Unblocked someone" };
export default function Activity() {
  const [list, setList] = useState<AuditEntry[]>(), [error, setError] = useState("");
  useEffect(() => { api.adminActivity().then((r) => setList(r.entries), (e) => setError(e.message)); }, []);
  const more = (d: AuditEntry["detail"]) => d && [typeof d.amount === "number" && inr(d.amount), d.reference && `reference ${d.reference}`, d.reason].filter(Boolean).join(", ");
  return <><h1>Activity</h1><p className="lead">Everything the team has done. Nobody can edit this list.</p>{error && <p role="alert" className="error">{error}</p>}{!list ? !error && <p aria-busy>Loading…</p> : list.length ? <ul className="rows">{list.map((e) => <li key={e.id}><div><b>{DID[e.action] ?? e.action}</b><span>{[e.what, more(e.detail)].filter(Boolean).join(". ")}</span></div><div><span>{e.who}</span><span>{when(e.at)}</span></div></li>)}</ul> : <p>Nothing yet.</p>}</>;
}
