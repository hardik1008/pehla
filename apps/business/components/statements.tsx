"use client";
import { inr, type Statement } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import Link from "next/link";
import { useEffect, useState } from "react";
const LINE: Record<string, string> = { order: "Order", reverse: "Order returned", refund: "Part of an order refunded", correct: "Order amount corrected", topup: "Money added online", fund: "Bank transfer received", takeback: "Payment taken back by the bank", promo: "Sponsored place", takeout: "Money taken out", "takeout-settle": "Money couldn’t be sent, returned to funds" };
const thisMonth = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7), name = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }), day = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const back = (n: number) => { const [y, m] = thisMonth().split("-").map(Number) as [number, number], d = new Date(Date.UTC(y, m - 1 - n, 1)); return d.toISOString().slice(0, 7); };
export function Statements() {
  const [month, setMonth] = useState(thisMonth), [s, setS] = useState<Statement>(), [error, setError] = useState("");
  useEffect(() => { let on = true; setError(""); setS(undefined); api.statement(month).then((r) => on && setS(r), (e) => on && setError(e.message)); return () => { on = false; }; }, [month]);
  const sum = (...k: string[]) => s!.lines.filter((l) => k.includes(l.kind)).reduce((n, l) => n + l.paise, 0), months = Array.from({ length: 12 }, (_, i) => back(i)).filter((m) => !s || m >= s.since.slice(0, 7) || m === month);
  // A cell that starts like a formula is made plain, so a spreadsheet can't run it.
  const safe = (x: string) => `"${(/^[=+\-@\t\r]/.test(x) ? `'${x}` : x).replace(/"/g, '""')}"`;
  const save = () => { const csv = ["date,what,order,rupees,our_fee_in_it", ...s!.lines.map((l) => [new Date(+new Date(l.at) + 330 * 60_000).toISOString().slice(0, 10), safe(LINE[l.kind] ?? l.kind), safe(l.ref ?? ""), (l.paise / 100).toFixed(2), (l.feePaise / 100).toFixed(2)].join(","))].join("\r\n"), a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv" })); a.download = `cashvapas-${s!.month}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  return <><div className="head noprint"><h1>Statement</h1><Link href="/money">Money</Link></div>
    <div className="split noprint" style={{ justifyContent: "flex-start", alignItems: "end", gap: 12, flexWrap: "wrap" }}><div className="field" style={{ minWidth: 220 }}><label htmlFor="month">Month</label><select id="month" value={month} onChange={(e) => setMonth(e.target.value)}>{months.map((m) => <option key={m} value={m}>{name(m)}</option>)}</select></div>{s && <><button className="btn small ghost" onClick={save}>Download</button><button className="btn small ghost" onClick={() => print()}>Print</button></>}</div>
    {error && <p role="alert" className="error">{error}</p>}{!s ? !error && <p aria-busy>Loading…</p> : <section className="panel"><h2>{s.brand}, {name(s.month)}</h2>
      <dl className="recap"><div><dt>Funds at the start</dt><dd>{inr(s.openingPaise)}</dd></div><div><dt>Money added</dt><dd>{inr(sum("topup", "fund", "takeback"))}</dd></div><div><dt>Orders, after returns</dt><dd>{inr(sum("order", "reverse", "refund", "correct"))}</dd></div><div><dt>Sponsored places</dt><dd>{inr(sum("promo"))}</dd></div><div><dt>Taken out</dt><dd>{inr(sum("takeout", "takeout-settle"))}</dd></div><div><dt><b>Funds at the end</b></dt><dd>{inr(s.closingPaise)}</dd></div></dl>
      <p className="soft">Our fees on orders that became final this month: {inr(s.finalFeesPaise)}. This statement isn’t a tax invoice.</p>
      {s.lines.length ? <ul className="rows lines">{s.lines.map((l, i) => <li key={i}><div><b>{LINE[l.kind] ?? l.kind}{l.ref && ` ${l.ref}`}</b><span>{day(l.at)}{l.feePaise > 0 && `. Includes our fee of ${inr(l.feePaise)}`}</span></div><b className={l.paise > 0 ? "good" : ""}>{l.paise > 0 ? "+" : "−"}{inr(Math.abs(l.paise))}</b></li>)}</ul> : <p>Nothing moved this month.</p>}</section>}</>;
}
