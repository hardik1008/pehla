"use client";
import { RISK_RULES, type AdminRisk } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAsk } from "@/components/ask";
import { day, when } from "@/components/bits";
import { useDesk } from "@/components/shell";
const TABS = [["open", "To look at"], ["decided", "Decided"]] as const;
/** What the numbers show, in words. Nothing is blocked or held because of a flag: a person looks, decides and says why. */
export default function Patterns() {
  const { d, busy, run } = useDesk(), ask = useAsk(), [show, setShow] = useState<(typeof TABS)[number][0]>("open"), [list, setList] = useState<AdminRisk["flags"]>(), [error, setError] = useState("");
  const load = useCallback(() => api.adminRisk(show).then((r) => { setList(r.flags); setError(""); }, (e) => setError(e.message)), [show]);
  useEffect(() => { setList(undefined); load(); }, [load, d.risks]);
  const decide = async (f: AdminRisk["flags"][number], status: "cleared" | "acted") => {
    const a = await ask(status === "cleared" ? { title: "Nothing wrong here?", about: "It comes back only if it gets worse.", fields: [{ id: "note", label: "What did you find? For the team" }], yes: "Clear it" }
      : { title: "What did you do about it?", about: "This only writes it down. To block someone or suspend a startup, do that on their page too.", fields: [{ id: "note", label: "What did you find and do? For the team" }, { id: "tell", label: "What to tell them, word for word (optional)", optional: true }], yes: "Save" });
    if (a) run(async () => { await api.adminRiskDecide(f.id, { status, note: a.note!, ...(a.tell ? { tell: a.tell } : {}) }); await load(); });
  };
  return <><h1>Patterns</h1><p className="lead">Things worth a second look. A flag only counts what happened. It never blocks anyone or holds money.</p>
    <div className="tabs" style={{ maxWidth: 420, marginBottom: 20 }}>{TABS.map(([k, name]) => <button key={k} aria-pressed={show === k} onClick={() => setShow(k)}>{name}</button>)}</div>{error && <p role="alert" className="error">{error}</p>}
    {!list ? !error && <p aria-busy>Loading…</p> : list.length ? <ul className="rows">{list.map((f) => <li key={f.id}><div><b>{RISK_RULES[f.rule].name}: {f.brandId ? <Link href={`/stores/${f.brandId}`}>{f.who}</Link> : f.who}</b><span>{f.detail}</span><span className="soft">The rule: {RISK_RULES[f.rule].about} First seen {day(f.firstAt)}{f.times > 1 && `, ${f.times} times`}.</span>{f.note && <span>{f.status === "cleared" ? "Cleared" : "Acted on"} by {f.decidedBy}, {when(f.decidedAt!)}: {f.note}</span>}</div>
      {f.status === "open" && <div className="acts"><button className="btn small ghost" disabled={busy} onClick={() => decide(f, "cleared")}>Nothing wrong</button><button className="btn small" disabled={busy} onClick={() => decide(f, "acted")}>I acted on it</button></div>}</li>)}</ul> : <p>{show === "open" ? "Nothing stands out right now. We look once an hour." : "None yet."}</p>}</>;
}
