"use client";
import type { Reward, Visit } from "@cashvapas/shared";
import { useEffect, useRef, useState } from "react";
/** The moment between us and the store: what's about to happen, and what to do if the order doesn't show up. */
export function Leave({ name, visit, reward = "cash", partner, close }: { name: string; visit: Visit; reward?: Reward; partner?: boolean; close: () => void }) {
  const box = useRef<HTMLDialogElement>(null), [copied, setCopied] = useState(false), chat = new URL(visit.url).host === "wa.me" ? "WhatsApp" : "Instagram";
  useEffect(() => { box.current?.showModal(); if (visit.code) return; const t = setTimeout(() => location.assign(visit.url), 1800); return () => clearTimeout(t); }, [visit]);
  // Pressing Back from the store can bring this page back exactly as it was left.
  useEffect(() => { const back = (e: PageTransitionEvent) => { if (e.persisted) close(); }; addEventListener("pageshow", back); return () => removeEventListener("pageshow", back); }, [close]);
  return <dialog ref={box} aria-labelledby="leave-title" onCancel={close}><div className="leave"><h2 id="leave-title">{visit.code ? "Give them this code" : `Taking you to ${name}`}</h2>
    {visit.code ? <><p className="visitcode">{visit.code}</p><p>{name} sells on {chat}. Send them your code when you order. After you pay, open your wallet and tell us the amount, so your cashback doesn’t depend on them remembering.</p><button className="btn ghost" onClick={() => navigator.clipboard.writeText(visit.code!).then(() => setCopied(true), () => {})}>{copied ? "Copied" : "Copy code"}</button></>
      : partner ? <p>Buy on the page that opens, without switching browsers or using another cashback site.{reward !== "none" && ` Big stores can take a few days to tell us. If your order isn’t in your wallet after three days, tell us there and our team will check.`}</p>
      : <p>Buy on the page that opens, without switching browsers. If your order isn’t in your wallet by tomorrow, tell us there. The store has 72 hours to answer. If it doesn’t, our team decides.</p>}
    <a className="btn big" href={visit.url} rel="noopener">{visit.code ? `Open ${chat}` : "Go now"}</a><button className="link" onClick={close}>Stay here</button></div></dialog>;
}
