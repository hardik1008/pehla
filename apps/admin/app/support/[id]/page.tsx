"use client";
import { TICKET_TOPICS, type AdminTicket } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { Thread } from "@cashvapas/web-ui/support";
import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import { useDesk } from "@/components/shell";
export default function Message({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params), { busy, run } = useDesk(), [t, setT] = useState<AdminTicket>(), [error, setError] = useState(""), [body, setBody] = useState("");
  const load = useCallback(() => api.adminTicket(id).then(setT, (e) => setError(e.message)), [id]); useEffect(() => { load(); }, [load]);
  if (!t) return error ? <p role="alert" className="error">{error}</p> : <p aria-busy>Loading…</p>;
  return <><h1 style={{ marginBottom: 8 }}>{TICKET_TOPICS.find((x) => x.id === t.topic)?.name}</h1><p className="soft">{t.from}{t.brand && `, runs ${t.brand}`}</p>{t.about && <p>{t.orderId ? <Link href={`/orders/${t.orderId}`}>{t.about}</Link> : t.about}</p>}
    <Thread messages={t.messages!} us="Our team" them="They" />
    <form className="reply" onSubmit={(e) => { e.preventDefault(); run(async () => { await api.adminAnswer(id, { body }); setBody(""); await load(); }); }}><div className="field"><label htmlFor="reply">Your answer</label><textarea id="reply" required minLength={5} maxLength={2000} rows={5} value={body} onChange={(e) => setBody(e.target.value)} /><small>They see it from “Cashvapas”, not from you. Never ask for a sign-in code or a UPI PIN.</small></div>
      <div className="acts" style={{ justifyContent: "flex-start" }}><button className="btn" disabled={busy}>Send answer</button>{t.status !== "closed" && <button type="button" className="btn ghost" disabled={busy} onClick={() => run(async () => { await api.adminAnswer(id, { close: true }); await load(); })}>Close it</button>}</div></form></>;
}
