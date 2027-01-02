"use client";
import { TICKET_OUTCOMES, TICKET_TOPICS, type AdminTicket } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import Link from "next/link";
import { useEffect, useState } from "react";
import { when } from "@/components/bits";
import { useDesk } from "@/components/shell";
const TABS = [["open", "To answer"], ["answered", "Answered"], ["closed", "Closed"]] as const;
export default function Support() {
  const { d } = useDesk(), [show, setShow] = useState<(typeof TABS)[number][0]>("open"), [list, setList] = useState<AdminTicket[]>(), [error, setError] = useState("");
  useEffect(() => { let on = true; setList(undefined); api.adminTickets(show).then((r) => on && setList(r.tickets), (e) => on && setError(e.message)); return () => { on = false; }; }, [show, d.tickets]);
  return <><h1>Messages</h1><p className="lead">From shoppers and founders. The one waiting longest is first.</p><div className="tabs" style={{ maxWidth: 420, marginBottom: 20 }}>{TABS.map(([k, name]) => <button key={k} aria-pressed={show === k} onClick={() => setShow(k)}>{name}</button>)}</div>{error && <p role="alert" className="error">{error}</p>}
    {!list ? !error && <p aria-busy>Loading…</p> : list.length ? <ul className="rows">{list.map((t) => <li key={t.id}><div><b><Link href={`/support/${t.id}`}>{TICKET_TOPICS.find((x) => x.id === t.topic)?.name}{t.about && `: ${t.about}`}</Link></b><span>{t.last}</span><span>{t.from}{t.brand && `, runs ${t.brand}`}{t.owner && `. With ${t.mine ? "you" : t.owner}`}</span>{t.outcome && <span>{TICKET_OUTCOMES[t.outcome]}</span>}</div><span style={{ whiteSpace: "nowrap" }}>{when(t.updatedAt)}</span></li>)}</ul> : <p>{show === "open" ? "Nobody is waiting for an answer." : "None."}</p>}</>;
}
