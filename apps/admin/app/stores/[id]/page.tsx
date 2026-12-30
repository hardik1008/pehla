"use client";
import { inr, pct, type Connection, type SellerRecord } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { Checks, Log, NAMES } from "@cashvapas/web-ui/connection";
import { Copy } from "@cashvapas/web-ui/form";
import { use, useCallback, useEffect, useState } from "react";
import { useAsk } from "@/components/ask";
import { SITE, storeState, Tag } from "@/components/bits";
import { useDesk } from "@/components/shell";
export default function Store({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params), { d, busy, run } = useDesk(), ask = useAsk(), b = d.brands.find((x) => x.id === id), [c, setC] = useState<Connection | null>(), [test, setTest] = useState<{ url: string; code: string | null }>(), [rec, setRec] = useState<SellerRecord>();
  useEffect(() => { api.adminSellerRecord(id).then(setRec, () => {}); }, [id]);
  const load = useCallback(() => api.adminConnection(id).then((r) => setC(r.connection), () => {}), [id]);
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load(); }, 5000); return () => clearInterval(t); }, [load]);
  if (!b) return <><h1>Store not found</h1><p>It may have been removed.</p></>;
  const [kind, text] = storeState(b);
  const fund = async () => { const a = await ask({ title: `Money received from ${b.name}`, about: "Only after it’s in your bank. Each bank reference counts once.", fields: [{ id: "amount", label: "Amount in rupees", type: "number", min: 1 }, { id: "ref", label: "Bank reference" }], yes: "Add funds" }); if (a) run(() => api.adminFund(id, Math.round(+a.amount! * 100), a.ref!)); };
  const suspend = async () => { if (await ask({ title: `Suspend ${b.name}?`, about: "Shoppers stop seeing it right away. Orders already placed still pay out.", yes: "Suspend" })) run(() => api.adminBrand(id, "suspended")); };
  const rates = async () => { const a = await ask({ title: `Change ${b.name}’s rates`, about: "New visits get the new rate. Visits already made keep the old one.", fields: [{ id: "commission", label: "Commission you get, %", type: "number", min: 0 }, ...(b.reward === "none" ? [] : [{ id: "rate", label: "Shoppers get, %", type: "number" as const, min: 0 }])], yes: "Change rates" }); if (a) run(() => api.partnerRates(id, { commissionBps: Math.round(+a.commission! * 100), publicBps: Math.round(+(a.rate ?? 0) * 100) })); };
  const counted = c?.method !== "tag";
  return <><h1 style={{ marginBottom: 8 }}>{b.name}</h1><p><Tag kind={kind}>{text}</Tag></p><p style={{ margin: "14px 0 18px", maxWidth: "62ch" }}>{b.tagline}. {b.ownerEmail && `Run by ${b.ownerEmail}. `}<a href={b.websiteUrl} target="_blank" rel="noopener noreferrer">Their store</a>{b.status === "approved" && <>, <a href={`${SITE}/b/${b.slug}`} target="_blank" rel="noopener">their page on Cashvapas</a></>}</p>
    <div className="acts" style={{ justifyContent: "flex-start" }}>{b.status !== "approved" && <button className="btn small" disabled={busy} onClick={() => run(() => api.adminBrand(id, "approved"))}>Approve</button>}<button className={`btn small ${b.status !== "approved" ? "ghost" : ""}`} disabled={busy} onClick={fund}>Add funds</button>{b.kind === "partner" && counted && <button className="btn small ghost" disabled={busy} onClick={rates}>Change rates</button>}{b.status !== "suspended" && <button className="btn small ghost" disabled={busy} onClick={suspend}>Suspend</button>}</div>
    <div className="side2"><div>{b.kind === "partner" && <><h2>What shoppers get</h2><p>{b.reward === "none" ? "Nothing back." : `${pct(b.publicBps ?? 0)} in ${b.reward === "points" ? "points" : "cash"}.`} {counted ? `The store pays you ${pct(b.commissionBps ?? 0)}. ` : "Sales show in the store’s own reports. "}{b.inApp ? "On the website and in the app." : "On the website only."}</p></>}<h2>Funds</h2><p>{inr(b.fundsPaise)}{b.creditPaise > 0 && `, and may go ${inr(b.creditPaise)} below zero before it hides`}</p>
        {rec && b.kind === "startup" && <><h2>Last 90 days</h2><p>Orders: {rec.orders}. Returned: {rec.returned}.</p><p className={rec.overruled >= 2 || rec.silent >= 3 ? "error" : "soft"}>Shoppers’ claims they refused: {rec.refused}. Left unanswered: {rec.silent}. Decided for the shopper by us: {rec.overruled}.</p></>}
        <h2>Messages from the store</h2>{c ? <Log c={c} /> : c === null ? <p>They haven’t connected their store yet.</p> : <p aria-busy>Loading…</p>}</div>
      {c && <aside className="slip"><h2>{NAMES[c.method]}</h2><p className={c.status === "live" ? "good" : c.status === "failing" ? "error" : "soft"} style={{ marginBottom: 20 }}>{c.status === "live" ? "Connected and healthy" : c.problem ?? "Not proven yet"}</p><Checks c={c} />
        {test && <><p style={{ marginTop: 20 }}>{test.code ? `Test code: ${test.code}` : "Open this link and place a test order. No money moves."}</p>{!test.code && <Copy label="Test link" value={test.url} />}</>}{counted && <button className="btn small ghost" style={{ marginTop: 20 }} disabled={busy} onClick={() => run(async () => { setTest(await api.adminTest(id)); await load(); })}>{test ? "New test link" : "Test this connection"}</button>}</aside>}</div></>;
}
