"use client";
import { countdown, dropState, inr, matchesSvg, pct, type Drop, type Drops as DropList, type MyDrops, type Visit } from "@cashvapas/shared";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@cashvapas/web-ui/api";
import { PushCard } from "./push";
import { Leave } from "./leave";
import { Photo } from "./ui";
import { useUser } from "@cashvapas/web-ui/user";

/** Live and upcoming drops. Polls while the tab is visible; the API answers everyone from a one-second cache. */
export function Drops({ first, slug, sharedBy }: { first: DropList; slug?: string; sharedBy?: string }) {
  const { user, who } = useUser(), router = useRouter(), path = usePathname();
  const [items, setItems] = useState(first.items), [mine, setMine] = useState<MyDrops>(), [now, setNow] = useState(() => Date.parse(first.now)), [busy, setBusy] = useState(""), [msg, setMsg] = useState<{ id: string; text: string }>();
  const [leaving, setLeaving] = useState<{ name: string; visit: Visit }>();
  const skew = useRef(0);
  const loadMine = useCallback(() => (user ? api.myDrops().then(setMine, () => {}) : setMine(undefined)), [user]);
  useEffect(() => { loadMine(); }, [loadMine]);
  useEffect(() => {
    let stop = false, timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (!document.hidden) try { const d = await api.drops(); if (stop) return; skew.current = Date.parse(d.now) - Date.now(); setNow(Date.parse(d.now)); setItems(d.items); } catch { /* the next poll tries again */ }
      if (!stop) timer = setTimeout(poll, 3000 + Math.random() * 1000);
    };
    poll();
    const tick = setInterval(() => setNow(Date.now() + skew.current), 1000);
    return () => { stop = true; clearTimeout(timer); clearInterval(tick); };
  }, []);
  const shown = items.filter((d) => (!slug || d.brand.slug === slug) && dropState(d, now, mine) !== "ended");
  if (!shown.length) return null;
  const toLogin = () => router.push(`/login?next=${encodeURIComponent(path + (sharedBy ? `?r=${encodeURIComponent(sharedBy)}` : ""))}`);
  async function act(d: Drop, what: () => Promise<unknown>) {
    setBusy(d.id); setMsg(undefined);
    try { if (!(await who())) { setBusy(""); return toLogin(); } await what(); } catch (e) { setMsg({ id: d.id, text: (e as Error).message }); }
    await loadMine(); setBusy("");
  }
  return <section className="band drops" aria-label="Drops">{leaving && <Leave {...leaving} close={() => setLeaving(undefined)} />}{shown.map((d) => {
    const s = dropState(d, now, mine), reminded = mine?.reminders.includes(d.id), claim = mine?.claims.find((c) => c.dropId === d.id), off = busy === d.id;
    const go = () => act(d, async () => setLeaving({ name: d.brand.name, visit: await api.claimDrop(d.id, sharedBy) }));
    return <article key={d.id} className="drop">
      {!slug && <Link href={`/b/${d.brand.slug}`} aria-label={d.brand.name}><Photo brand={d.brand} /></Link>}
      <div><h2>{pct(d.bps)} back{slug ? "" : ` at ${d.brand.name}`}</h2><p>For the first {d.slots} buyers, on up to {inr(d.orderCapPaise)}. The usual rate is {pct(user?.isMember ? d.memberBps : d.publicBps)}.</p>
        <div className="matches" aria-hidden dangerouslySetInnerHTML={{ __html: matchesSvg(d.left, d.slots) }} />
        <p className="left"><b>{s === "upcoming" ? `${d.slots} places` : `${d.left} of ${d.slots} left`}</b><span suppressHydrationWarning>{s === "upcoming" ? `Starts in ${countdown(Date.parse(d.startsAt) - now)}` : s === "held" ? `Your place is held for ${countdown(Date.parse(claim!.expiresAt) - now)}` : `Ends in ${countdown(Date.parse(d.endsAt) - now)}`}</span></p></div>
      <div className="act">
        {s === "upcoming" && <button className="btn big" disabled={off} aria-pressed={!!reminded} onClick={() => act(d, () => api.remindDrop(d.id, !reminded))}>{reminded ? "We’ll remind you" : "Remind me"}</button>}
        {s === "live" && <button className="btn big" disabled={off} onClick={go}>{off ? "Getting your place…" : "Claim a place"}</button>}
        {s === "held" && <button className="btn big" disabled={off} onClick={go}>Go to the store</button>}
        {s === "ordered" && <p className="done">You got one. It’s in your <Link href="/wallet">wallet</Link>.</p>}
        {s === "sold_out" && <p className="done">All taken. A place reopens if someone doesn’t order.</p>}
        {s === "live" && <small>We hold your place for {d.holdMinutes} minutes.</small>}{s === "held" && <small>Order before the time runs out to keep this rate.</small>}{s === "upcoming" && <small>We’ll tell you ten minutes before.</small>}{s === "upcoming" && reminded && <PushCard compact />}
        {msg?.id === d.id && <p role="alert">{msg.text}</p>}</div></article>;
  })}</section>;
}
