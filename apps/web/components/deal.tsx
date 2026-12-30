"use client";
import { back, inr, type Deal, type Visit } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useUser } from "@cashvapas/web-ui/user";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Leave } from "./leave";
/** Something on sale at another shop. It says whose post it was, where the link goes, and promises cashback only when the link itself counts. */
export function DealCard({ deal: d }: { deal: Deal }) {
  const { who } = useUser(), router = useRouter(), [visit, setVisit] = useState<Visit>(), [busy, setBusy] = useState(false), [error, setError] = useState(""), s = d.store?.tracked ? d.store : null, earns = !!s && s.reward !== "none";
  async function go() {
    setBusy(true); setError("");
    try {
      if (earns && !(await who())) return router.push("/login?next=/deals");
      const v = await api.visitDeal(d.id);
      if (earns) setVisit(v); else location.assign(v.url);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <li className="deal">{visit && s && <Leave name={s.name} visit={visit} reward={s.reward} partner close={() => setVisit(undefined)} />}<h3>{d.title}</h3>
    {d.pricePaise && <p className="cost"><b>{inr(d.pricePaise)}</b>{d.wasPaise && <> <s><span className="sr">Before: </span>{inr(d.wasPaise)}</s></>}</p>}
    {d.code && <p>Use code <b className="code2">{d.code}</b></p>}
    {s ? <button className="btn" onClick={go} disabled={busy}>{busy ? "Opening…" : earns ? `Get ${back(s.bps, s.reward)} at ${s.name}` : `See it on ${d.host}`}</button> : <a className="btn" href={d.url} target="_blank" rel="noopener nofollow sponsored">See it on {d.host}</a>}
    {error && <p role="alert" className="error">{error}</p>}
    <p className="soft">{d.channel && <>From {d.postUrl ? <a href={d.postUrl} target="_blank" rel="noopener nofollow">{d.channel}</a> : d.channel} on Telegram. </>}{s ? (earns ? "We earn a commission and share it with you." : "No cashback here. We may earn a commission.") : d.store ? <>For {d.store.reward === "points" ? "points" : "cashback"}, go through <Link href={`/b/${d.store.slug}`}>{d.store.name}</Link> instead.</> : "No cashback on this one."}</p></li>;
}
