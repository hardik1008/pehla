"use client";
import { TICKET_TOPICS, type Ticket, type TicketTopic } from "@cashvapas/shared";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
const when = (s: string) => new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const STATE = { open: "With our team", answered: "Answered", closed: "Closed" } as const;
/** A conversation with our team. `us` and `them` name the two sides for whoever is reading. */
export function Thread({ messages, us, them }: { messages: NonNullable<Ticket["messages"]>; us: string; them: string }) {
  return <ol className="thread">{messages.map((m) => <li key={m.id} className={m.fromTeam ? "team" : ""}><b>{m.fromTeam ? us : them}</b><p>{m.body || "This message was removed."}</p><time dateTime={m.at}>{when(m.at)}</time></li>)}</ol>;
}
type About = { conversionId?: string; orderId?: string; payoutId?: string };
/** Writing to our team. `about` ties it to one order, so nobody has to explain which. */
export function AskUs({ topic, about, done }: { topic?: TicketTopic; about?: About; done?: (id: string) => void }) {
  const [t, setT] = useState<TicketTopic>(topic ?? "order"), [body, setBody] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false), [sent, setSent] = useState(false);
  async function send(e: React.FormEvent) { e.preventDefault(); setBusy(true); setError(""); try { const r = await api.askSupport({ topic: topic ?? t, body, ...about }); setBody(""); setSent(true); done?.(r.id); } catch (x) { setError((x as Error).message); } finally { setBusy(false); } }
  if (sent && !done) return <p role="status" className="note">We have your message. We’ll tell you when we’ve answered.</p>;
  return <form className="reply" onSubmit={send}>{!topic && <div className="field"><label htmlFor="ask-topic">What is it about?</label><select id="ask-topic" value={t} onChange={(e) => setT(e.target.value as TicketTopic)}>{TICKET_TOPICS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>}
    <div className="field"><label htmlFor="ask-body">What happened?</label><textarea id="ask-body" required minLength={5} maxLength={2000} rows={4} value={body} onChange={(e) => setBody(e.target.value)} /><small>Never send a sign-in code, a UPI PIN or a card number. We don’t ask for them.</small></div>
    {error && <p role="alert" className="error">{error}</p>}<button className="btn" disabled={busy}>{busy ? "Sending…" : "Send to our team"}</button></form>;
}
/** Everything they've asked us. */
export function Conversations({ version = 0 }: { version?: number }) {
  const [list, setList] = useState<Ticket[]>(), [error, setError] = useState("");
  useEffect(() => { api.tickets().then((r) => setList(r.tickets), (e) => setError(e.message)); }, [version]);
  if (error) return <p role="alert" className="error">{error}</p>;
  if (!list) return <p aria-busy>Loading…</p>;
  return list.length ? <ul className="rows">{list.map((t) => <li key={t.id}><div><b><Link href={`/support/${t.id}`}>{t.about ?? TICKET_TOPICS.find((x) => x.id === t.topic)?.name}</Link></b><span>{t.last}</span><span>{when(t.updatedAt)}</span></div><span className={t.status === "answered" ? "good" : "soft"} style={{ whiteSpace: "nowrap" }}>{STATE[t.status]}</span></li>)}</ul> : <p>You haven’t written to us yet.</p>;
}
export function Conversation({ id }: { id: string }) {
  const [t, setT] = useState<Ticket>(), [error, setError] = useState(""), [body, setBody] = useState(""), [busy, setBusy] = useState(false);
  const load = useCallback(() => api.ticket(id).then(setT, (e) => setError(e.message)), [id]);
  useEffect(() => { load(); const k = setInterval(() => { if (!document.hidden) load(); }, 20_000); return () => clearInterval(k); }, [load]);
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setError(""); try { await f(); await load(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  if (!t) return error ? <p role="alert" className="error">{error}</p> : <p aria-busy>Loading…</p>;
  return <><p className="soft">{TICKET_TOPICS.find((x) => x.id === t.topic)?.name}{t.about && `. ${t.about}`}. {STATE[t.status]}</p><Thread messages={t.messages!} us="Cashvapas" them="You" />
    <form className="reply" onSubmit={(e) => { e.preventDefault(); run(async () => { await api.replyTicket(id, body); setBody(""); }); }}><div className="field"><label htmlFor="reply">{t.status === "closed" ? "Write again to reopen this" : "Add to this"}</label><textarea id="reply" required minLength={5} maxLength={2000} rows={3} value={body} onChange={(e) => setBody(e.target.value)} /></div>{error && <p role="alert" className="error">{error}</p>}
      <div className="acts" style={{ justifyContent: "flex-start" }}><button className="btn" disabled={busy}>Send</button>{t.status !== "closed" && <button type="button" className="btn ghost" disabled={busy} onClick={() => run(() => api.closeTicket(id))}>It’s sorted</button>}</div></form></>;
}
