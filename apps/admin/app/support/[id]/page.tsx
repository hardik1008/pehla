"use client";
import { TICKET_OUTCOMES, TICKET_TOPICS, type AdminTicket, type TicketOutcome } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { Thread } from "@cashvapas/web-ui/support";
import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import { useAsk } from "@/components/ask";
import { when } from "@/components/bits";
import { useDesk } from "@/components/shell";
export default function Message({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params), { busy, run } = useDesk(), [t, setT] = useState<AdminTicket>(), [error, setError] = useState(""), [body, setBody] = useState(""), [note, setNote] = useState(""), ask = useAsk();
  const close = async () => { const a = await ask({ title: "Close this message?", about: "Only our team sees how it ended. If they write again, it opens again.", fields: [{ id: "outcome", label: "How did it end?", choices: Object.entries(TICKET_OUTCOMES) }, { id: "resolution", label: "In a few words" }], yes: "Close it" }); if (a) run(async () => { await api.adminAnswer(id, { close: true, outcome: a.outcome as TicketOutcome, resolution: a.resolution! }); await load(); }); };
  const load = useCallback(() => api.adminTicket(id).then(setT, (e) => setError(e.message)), [id]); useEffect(() => { load(); }, [load]);
  if (!t) return error ? <p role="alert" className="error">{error}</p> : <p aria-busy>Loading…</p>;
  return <><h1 style={{ marginBottom: 8 }}>{TICKET_TOPICS.find((x) => x.id === t.topic)?.name}</h1><p className="soft">{t.from}{t.brand && `, runs ${t.brand}`}</p>{t.about && <p>{t.orderId ? <Link href={`/orders/${t.orderId}`}>{t.about}</Link> : t.about}</p>}
    <p className="split"><span>{t.mine ? "You’re looking after this." : t.owner ? `${t.owner} is looking after this.` : "Nobody is looking after this yet."}</span><button className="btn small ghost" disabled={busy} onClick={() => run(async () => { await api.adminTake("support", id, !t.mine); await load(); })}>{t.mine ? "Let it go" : t.owner ? "Take over" : "I’ll take it"}</button></p>
    {t.outcome && <p className="note"><b>{TICKET_OUTCOMES[t.outcome]}.</b> {t.resolution}</p>}
    <Thread messages={t.messages!} us="Our team" them="They" />
    <form className="reply" onSubmit={(e) => { e.preventDefault(); run(async () => { await api.adminAnswer(id, { body }); setBody(""); await load(); }); }}><div className="field"><label htmlFor="reply">Your answer</label><textarea id="reply" required minLength={5} maxLength={2000} rows={5} value={body} onChange={(e) => setBody(e.target.value)} /><small>They see it from “Cashvapas”, not from you. Never ask for a sign-in code or a UPI PIN.</small></div>
      <div className="acts" style={{ justifyContent: "flex-start" }}><button className="btn" disabled={busy}>Send answer</button>{t.status !== "closed" && <button type="button" className="btn ghost" disabled={busy} onClick={close}>Close it</button>}</div></form>
    <section style={{ marginTop: 32 }}><h2>Notes for the team</h2><p className="soft">They never see these.</p>{!!t.notes?.length && <ul className="rows">{t.notes.map((n) => <li key={n.id}><div><b>{n.by}</b><span>{n.body}</span></div><span style={{ whiteSpace: "nowrap" }}>{when(n.at)}</span></li>)}</ul>}
      <form className="reply" onSubmit={(e) => { e.preventDefault(); run(async () => { await api.adminAnswer(id, { note }); setNote(""); await load(); }); }}><div className="field"><label htmlFor="note">Add a note</label><textarea id="note" required minLength={5} maxLength={2000} rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></div><div><button className="btn small ghost" disabled={busy}>Save note</button></div></form></section></>;
}
