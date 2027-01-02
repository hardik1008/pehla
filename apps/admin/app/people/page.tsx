"use client";
import { inr, type AdminPerson } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useState } from "react";
import { useAsk } from "@/components/ask";
import { day, Tag } from "@/components/bits";
import { useDesk } from "@/components/shell";
export default function People() {
  const { busy, run, can } = useDesk(), ask = useAsk(), [f, setF] = useState(""), [list, setList] = useState<AdminPerson[]>(), find = async () => setList((await api.adminPeople(f)).people);
  const block = async (p: AdminPerson) => { const a = await ask({ title: "Block this person?", about: "They’re signed out everywhere and can’t sign in or withdraw. Their money stays on record.", fields: [{ id: "reason", label: "Reason, for the team only" }], yes: "Block" }); if (a) run(async () => { await api.adminBlock(p.id, { on: true, reason: a.reason! }); await find(); }); };
  return <><h1>People</h1><p className="lead">Look someone up when they contact you.</p><form className="find" onSubmit={(e) => { e.preventDefault(); run(find); }}><input aria-label="Email or phone number" type="search" required minLength={3} placeholder="Start of an email or phone number" value={f} onChange={(e) => setF(e.target.value)} /><button className="btn" disabled={busy}>Find</button></form>
    {list && (list.length ? <ul className="rows">{list.map((p) => <li key={p.id}><div><b>{[p.email, p.phone].filter(Boolean).join(", ")}</b><span>Joined {day(p.createdAt)}. {p.orders} {p.orders === 1 ? "order" : "orders"}, {p.returned} returned, {p.reports} reported missing</span><span>{inr(p.availablePaise)} ready, {inr(p.pendingPaise)} waiting{p.brand && `. Sells for ${p.brand}`}</span>{p.blockedAt && <span><Tag kind="bad">Blocked {day(p.blockedAt)}: {p.blockReason}</Tag></span>}</div>
      {p.role === "admin" ? <Tag kind="good">Team</Tag> : !can("people") ? null : p.blockedAt ? <button className="btn small ghost" disabled={busy} onClick={() => run(async () => { await api.adminBlock(p.id, { on: false }); await find(); })}>Unblock</button> : <button className="btn small ghost" disabled={busy} onClick={() => block(p)}>Block</button>}</li>)}</ul> : <p>Nobody matches that.</p>)}</>;
}
