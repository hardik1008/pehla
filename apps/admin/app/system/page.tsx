"use client";
import type { SystemState } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useEffect, useState } from "react";
import { Tag, when } from "@/components/bits";
const JOB: Record<string, string> = { "tell the watcher": "Tell the outside watcher we’re up", "bank match": "Compare with the bank" };
export default function System() {
  const [s, setS] = useState<SystemState>(), [error, setError] = useState("");
  useEffect(() => { const load = () => { if (!document.hidden) api.adminSystem().then((x) => { setS(x); setError(""); }, (e) => setError(e.message)); }; load(); const t = setInterval(load, 15_000); return () => clearInterval(t); }, []);
  const late = s?.jobs.filter((j) => j.late) ?? [], old = !s?.backupAt || Date.now() - +new Date(s.backupAt) > 36 * 3600_000;
  return <><h1>System</h1><p className="lead">What runs by itself in the background.</p>{error && <p role="alert" className="error">We can’t reach the server: {error}</p>}{!s ? !error && <p aria-busy>Loading…</p> : <>
    <dl className="stats"><div><dt>Background jobs</dt><dd>{late.length ? `${late.length} late` : "All on time"}</dd></div><div><dt>Messages not delivered</dt><dd>{s.deadMessages}</dd><p className="sub">In 7 days. {s.lateMessages} running late now</p></div><div><dt>Orders refused from stores</dt><dd>{s.rejectedOrders}</dd><p className="sub">In 24 hours</p></div><div><dt>Database</dt><dd>{(s.dbBytes / 1048576).toFixed(0)} MB</dd><p className="sub">{s.dbMs} ms to answer, {s.connections} connections</p></div></dl>
    <h2>Backups</h2><p className={old ? "error" : ""}>{s.backupAt ? `Last backup ${when(s.backupAt)}.` : "No backup has been recorded on this server."}{old && " There should be one every day."}</p><p className="soft">{s.offsiteAt ? `Copied to another place ${when(s.offsiteAt)}.` : "No copy is kept anywhere else yet."} {s.restoredAt ? `Last restored as a test ${when(s.restoredAt)}, and the books balanced.` : "None has been restored as a test yet."}</p>
    <h2>Jobs</h2><ul className="rows">{s.jobs.map((j) => <li key={j.name}><div><b>{JOB[j.name] ?? j.name[0]!.toUpperCase() + j.name.slice(1)}</b><span>{j.at ? `Last ran ${when(j.at)}` : "Hasn’t run yet"}</span></div><Tag kind={j.late ? "bad" : "good"}>{j.late ? "Late" : "On time"}</Tag></li>)}</ul></>}</>;
}
