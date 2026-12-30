"use client";
import { inr, pct } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import Link from "next/link";
import { useAsk } from "@/components/ask";
import { day, when } from "@/components/bits";
import { useDesk, waiting } from "@/components/shell";
export default function Queue() {
  const { d, busy, run } = useDesk(), ask = useAsk(), fresh = d.brands.filter((b) => b.status === "review");
  const acts = (yes: () => Promise<unknown>, no: () => Promise<unknown>, yesText = "Approve", noText = "Reject") => <div className="acts"><button className="btn small" disabled={busy} onClick={() => run(yes)}>{yesText}</button><button className="btn small ghost" disabled={busy} onClick={() => run(no)}>{noText}</button></div>;
  const decline = async (id: string) => { const a = await ask({ title: "Decline this order?", about: "This is final. The shopper sees your reason.", fields: [{ id: "reason", label: "Reason" }], yes: "Decline" }); if (a) run(() => api.adminMissing(id, { approve: false, reason: a.reason! })); };
  return <><h1>To review</h1>{!waiting(d) && <p>All caught up.</p>}
    {fresh.length > 0 && <><h2>Startups</h2><ul className="rows">{fresh.map((b) => <li key={b.id}><div><b><Link href={`/stores/${b.id}`}>{b.name}</Link></b><span>{b.tagline}</span><span><a href={b.websiteUrl} target="_blank" rel="noopener noreferrer">{b.websiteUrl}</a>, {b.ownerEmail}</span></div>{acts(() => api.adminBrand(b.id, "approved"), () => api.adminBrand(b.id, "suspended"))}</li>)}</ul></>}
    {d.offers.length > 0 && <><h2>Offers</h2><ul className="rows">{d.offers.map((o) => <li key={o.id}><div><b>{o.brandName}: {o.title}</b><span>{pct(o.publicBps)} for everyone, {pct(o.memberBps)} campus, {pct(o.sharerBps)} sharing. Budget {inr(o.budgetPaise)}</span><span>{o.landingUrl}</span></div>{acts(() => api.adminOffer(o.id, "live"), () => api.adminOffer(o.id, "rejected"))}</li>)}</ul></>}
    {d.drops.length > 0 && <><h2>Drops</h2><ul className="rows">{d.drops.map((x) => <li key={x.id}><div><b>{x.brandName}: {pct(x.bps)} back for {x.slots} buyers</b><span>{x.offerTitle}. Starts {when(x.startsAt)}</span><span className={x.fundsPaise < x.maxCostPaise ? "error" : ""}>Costs at most {inr(x.maxCostPaise)}. They have {inr(x.fundsPaise)}.</span></div>{acts(() => api.adminDrop(x.id, "approved"), () => api.adminDrop(x.id, "rejected"))}</li>)}</ul></>}
    {d.missing.length > 0 && <><h2>Missing orders</h2><p className="soft">The startup said no, this shopper reports often, or they say the startup got an order wrong. Ask both for proof, such as the chat or a UPI receipt, before you decide.</p><ul className="rows">{d.missing.map((m) => <li key={m.id}><div><b>{m.brandName}, order {m.orderRef}, {inr(m.amountPaise)}</b><span>Visited {day(m.clickedAt)}, reported {day(m.createdAt)}. This shopper has made {m.reports} {m.reports === 1 ? "report" : "reports"}.{m.paymentRef && ` UPI reference ${m.paymentRef}.`}</span>{m.orderStatus && <span>{m.orderStatus === "reversed" ? "The startup marked it returned. The shopper says they kept it." : `The startup entered ${inr(m.orderPaise ?? 0)}. The shopper says they paid more.`} They wrote: {m.note}</span>}{m.reason && <span>The startup said: {m.reason}</span>}</div>
      <div className="acts"><button className="btn small" disabled={busy} onClick={() => run(() => api.adminMissing(m.id, { approve: true }))}>Approve</button><button className="btn small ghost" disabled={busy} onClick={() => decline(m.id)}>Decline</button></div></li>)}</ul></>}</>;
}
