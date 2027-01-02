"use client";
import { STAFF_LEVELS, type AdminTeam } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { Field } from "@cashvapas/web-ui/form";
import { useCallback, useEffect, useState } from "react";
import { useAsk } from "@/components/ask";
import { Tag, when } from "@/components/bits";
import { useDesk } from "@/components/shell";
const GIVE = ["operations", "admin"] as const;
type Level = (typeof GIVE)[number];
/** Only super admins get here. */
export default function Team() {
  const { busy, run } = useDesk(), ask = useAsk(), [list, setList] = useState<AdminTeam["people"]>(), [email, setEmail] = useState(""), [level, setLevel] = useState<Level>("operations");
  const load = useCallback(() => api.adminTeam().then((r) => setList(r.people), () => setList([])), []);
  useEffect(() => { load(); }, [load]);
  const give = async (who: string, to: Level) => { if (await ask({ title: `Give ${who} the ${STAFF_LEVELS[to].name.toLowerCase()} role?`, about: `${STAFF_LEVELS[to].about}. They have to sign in again.`, yes: "Give role" })) run(async () => { await api.setStaff(who, to); setEmail(""); await load(); }); };
  const remove = async (who: string) => { if (await ask({ title: `Take ${who} off the team?`, about: "They’re signed out everywhere and lose access right away. Their own shopping account stays.", yes: "Take off the team" })) run(async () => { await api.setStaff(who, null); await load(); }); };
  return <><h1>Team</h1><p className="lead">Who works on Cashvapas, and what they can do. Every change is kept under Activity.</p>
    {!list ? <p aria-busy>Loading…</p> : <ul className="rows">{list.map((p) => <li key={p.id}><div><b style={{ overflowWrap: "anywhere" }}>{p.email}</b><span>{STAFF_LEVELS[p.level].name}. {p.seenAt ? `Last here ${when(p.seenAt)}` : "Not signed in"}</span>{!p.passkey && <span><Tag kind="wait">No passkey yet</Tag></span>}</div>
      {p.level === "super" ? <span className="soft">Set on the server</span> : <div className="acts"><button className="btn small ghost" disabled={busy} onClick={() => give(p.email, p.level === "admin" ? "operations" : "admin")}>{p.level === "admin" ? "Change to operations" : "Make admin"}</button><button className="btn small ghost" disabled={busy} onClick={() => remove(p.email)}>Remove</button></div>}</li>)}</ul>}
    <h2>Add someone</h2><form className="offerform" onSubmit={(e) => { e.preventDefault(); give(email.trim().toLowerCase(), level); }}>
      <Field id="t-email" label="Work email" hint="They sign in with this"><input id="t-email" type="email" required maxLength={200} autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      <Field id="t-level" label="Role"><select id="t-level" value={level} onChange={(e) => setLevel(e.target.value as Level)}>{GIVE.map((l) => <option key={l} value={l}>{STAFF_LEVELS[l].name}</option>)}</select></Field>
      <p className="note wide">{STAFF_LEVELS[level].about}.</p><button className="btn big wide" disabled={busy}>Add to the team</button></form></>;
}
