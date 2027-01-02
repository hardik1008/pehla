"use client";
import { inr, pct, type AdminOrder } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { ItemLines } from "@cashvapas/web-ui/items";
import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import { orderState, Tag, when } from "@/components/bits";
import { useDesk } from "@/components/shell";
const METHOD: Record<string, string> = { cash: "cash", upi: "UPI" };
/** What happened, in words. Every line comes from a record that can't be edited. */
const DID: Record<string, (d: any) => string> = {
  "visit.scan": () => "Scanned the code at the stall", "visit.link": () => "Opened the store from Cashvapas",
  "order.started": (d) => `Made a bill${d?.amountPaise ? ` of ${inr(d.amountPaise)}` : ""}`, "order.handed": (d) => d?.handover === "part" ? "Handed over some of it" : "Handed it over", "order.got": () => "Said they have their order",
  "order.placed": (d) => `Entered a bill of ${inr(d.amountPaise)}`, "order.paid": (d) => `Said they paid${d.method ? ` by ${METHOD[d.method]}` : ""}`, "order.amount": (d) => `Said the bill was ${inr(d.amountPaise)} instead`, "order.agreed": (d) => `Agreed to ${inr(d.amountPaise)}`, "order.confirmed": (d) => `Confirmed the payment${d.amountPaise ? ` of ${inr(d.amountPaise)}` : ""}`,
  "order.declined": (d) => `Said no: ${d.reason}`, "order.cancelled": () => "Cancelled the bill", "order.expired": () => "Nobody confirmed it in time", "order.returned": () => "Recorded a full return", "order.refunded": (d) => `Gave back ${inr(d.amountPaise)}`, "order.reported": () => "Reported it to our team", "order.approved": (d) => `Approved the report${d.amountPaise ? ` at ${inr(d.amountPaise)}` : ""}`, "order.refused": (d) => `Declined the report: ${d.reason}`,
  "sale.added": () => "Entered the sale", "sale.returned": () => "Marked the sale returned", "sale.recorded": (d) => `Order of ${inr(d.amountPaise)} recorded (${SOURCE[d.source] ?? d.source})`,
  "report.sent": (d) => `Reported a missing order of ${inr(d.amountPaise)}`, "report.approved": () => "The report was accepted", "report.closed": (d) => `The report was declined${d.reason ? `: ${d.reason}` : ""}`, "report.declined": (d) => `The startup said no${d.reason ? `: ${d.reason}` : ""}`, "missing.approved": () => "Approved the report", "missing.closed": (d) => `Declined the report${d?.reason ? `: ${d.reason}` : ""}`,
  "money.order": (d) => d.paise ? `${inr(d.paise)} cashback added, waiting` : "Money set aside", "money.confirm": (d) => d.paise ? `${inr(d.paise)} cashback released` : "Released", "money.reverse": () => "Cashback taken back", "money.correct": () => "Amount corrected in the books", "money.refund": (d) => `${inr(d.amountPaise)} refunded, cashback reduced`,
};
const SOURCE: Record<string, string> = { manual: "typed in", place: "at a stall", missing: "from a report", api: "by the store’s server", shopify: "by Shopify", woocommerce: "by WooCommerce", network: "by the affiliate network" };
const WHO = { customer: "Customer", seller: "Startup", team: "Our team", system: "Automatic" };
const PAID: Record<string, string> = { none: "Not said", claimed: "The customer says so. Not confirmed.", received: "Confirmed by the seller", checking: "Our team is checking", returned: "Given back" }, HAND: Record<string, string> = { none: "Not handed over yet", part: "Some of it handed over", done: "Handed over", returned: "Returned" };
export default function Order({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params), { d, can } = useDesk(), [o, setO] = useState<AdminOrder>(), [error, setError] = useState("");
  const load = useCallback(() => api.adminOrder(id).then(setO, (e) => setError(e.message)), [id]); useEffect(() => { load(); }, [load]);
  if (!o) return error ? <><h1>Order not found</h1><p>{error}</p></> : <p aria-busy>Loading…</p>;
  const sale = o.sales.at(-1), report = o.reports.at(-1), [kind, text] = orderState({ sale: sale?.status ?? null, stall: o.stall?.status ?? null, report: report?.status ?? null }), open = d.missing.some((m) => o.reports.some((r) => r.id === m.id));
  return <><h1 style={{ marginBottom: 8 }}>{o.brandName}{(o.code ?? sale?.orderRef) && `, ${o.code ?? sale?.orderRef}`}</h1><p><Tag kind={kind}>{text}</Tag></p>
    <div className="side2"><div><h2>What happened</h2><ol className="timeline">{o.steps.map((s, i) => <li key={i}><b>{DID[s.what]?.(s.data ?? {}) ?? s.what}</b><span>{WHO[s.role]}{s.by && `, ${s.by}`}</span><time dateTime={s.at}>{when(s.at)}</time></li>)}</ol></div>
      <aside className="slip"><h2>Facts</h2><dl className="facts">
        <dt>Customer</dt><dd>{o.who ?? "Not signed in"}</dd><dt>Startup</dt><dd>{can("startups") ? <Link href={`/stores/${o.brandId}`}>{o.brandName}</Link> : o.brandName}{o.suspended && ", suspended"}{o.owner && <span>{o.owner}</span>}</dd>
        {o.stall && <><dt>Place</dt><dd>{o.stall.place}</dd><dt>Bill</dt><dd>{inr(o.stall.amountPaise)}{o.stall.offeredPaise !== null && <span>The seller says {inr(o.stall.offeredPaise)}</span>}</dd><dt>Payment</dt><dd>{PAID[o.stall.payment]}{o.stall.method && <span>{METHOD[o.stall.method] === "UPI" ? "UPI" : "Cash"}{o.stall.paymentRef && `, reference ${o.stall.paymentRef}`}</span>}</dd><dt>Goods</dt><dd>{o.stall.status !== "accepted" && o.stall.handover === "none" ? "Not recorded" : HAND[o.stall.handover]}</dd>{o.stall.startedBy && <><dt>Started by</dt><dd>{o.stall.startedBy}, for the seller</dd></>}{o.stall.items.length > 0 && <div className="set"><dt>Items</dt><dd><ItemLines items={o.stall.items} /></dd></div>}</>}
        {o.sales.map((v) => <div key={v.id} className="set"><dt>Sale {v.orderRef}</dt><dd>{inr(v.amountPaise)}{v.refundedPaise > 0 && `, ${inr(v.refundedPaise)} refunded`}<span>Cashback {inr(v.cashbackPaise)}{v.sharerPaise > 0 && `, friend ${inr(v.sharerPaise)}`}, our fee {inr(v.feePaise)}</span><span>{v.status === "pending" ? `Unlocks ${when(v.confirmAt)}` : v.status === "confirmed" ? "Released" : "Cancelled"}{v.checkedAt && ". Checked by our team"}</span></dd></div>)}
        {o.reports.map((r) => <div key={r.id} className="set"><dt>Report</dt><dd>{inr(r.amountPaise)}, order {r.orderRef}{r.paymentRef && <span>UPI reference {r.paymentRef}</span>}{r.note && <span>They wrote: {r.note}</span>}{r.unanswered && <span>The startup didn’t answer in time</span>}</dd></div>)}
        <dt>Rate when they visited</dt><dd>{o.rates.flatPaise ? `${inr(o.rates.flatPaise)} back on each order` : `${pct(o.rates.userBps)} back on up to ${inr(o.rates.orderCapPaise)}`}{o.rates.minOrderPaise > 0 && <span>On bills of {inr(o.rates.minOrderPaise)} or more</span>}{o.rates.version && <span>Version {o.rates.version} of the offer</span>}<span>{o.shared && `${pct(o.rates.sharerBps)} for the friend who shared. `}Our fee {pct(o.rates.feeBps)}. {o.rates.holdDays} days to return.</span></dd></dl>
        {open && can("startups") && <Link className="btn small" href="/queue">Decide the report</Link>}</aside></div></>;
}
