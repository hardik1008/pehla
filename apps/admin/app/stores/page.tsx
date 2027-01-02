"use client";
import { inr } from "@cashvapas/shared";
import Link from "next/link";
import { useState } from "react";
import { storeState, Tag } from "@/components/bits";
import { useDesk } from "@/components/shell";
export default function Stores() {
  const { d, can } = useDesk(), [f, setF] = useState(""), rank = { bad: 0, wait: 1, good: 2 };
  const list = d.brands.filter((b) => `${b.name} ${b.ownerEmail}`.toLowerCase().includes(f.trim().toLowerCase())).sort((a, b) => rank[storeState(a)[0]] - rank[storeState(b)[0]]);
  return <><div className="split" style={{ marginBottom: 22 }}><h1>Stores</h1><div className="acts"><Link href="/stores/startup" className="btn small">Add a startup</Link>{can("settings") && <Link href="/stores/new" className="btn small ghost">Add a partner store</Link>}</div></div>
    <div className="find"><input aria-label="Find a store" type="search" placeholder="Find by name or owner" value={f} onChange={(e) => setF(e.target.value)} /></div>
    {list.length ? <ul className="rows">{list.map((b) => { const [kind, text] = storeState(b); return <li key={b.id}><div><b><Link href={`/stores/${b.id}`}>{b.name}</Link></b><span>{b.kind === "partner" ? "Partner store" : b.ownerEmail}</span></div><div><Tag kind={kind}>{text}</Tag><span>{inr(b.fundsPaise)} in funds</span></div></li>; })}</ul> : <p>{d.brands.length ? "No store matches that." : "No stores yet. Startups appear here as soon as someone lists one."}</p>}</>;
}
