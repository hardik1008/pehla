"use client";
import { inr, type StudioCustomers } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useEffect, useState } from "react";
import { useBusiness } from "./shell";
const day = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
export function Customers() {
  const { s } = useBusiness(), [d, setD] = useState<StudioCustomers>(), [page, setPage] = useState(0), [repeat, setRepeat] = useState(false), [error, setError] = useState("");
  useEffect(() => { let on = true; setError(""); api.customers(page, repeat).then((r) => on && setD(r), (e) => on && setError(e.message)); return () => { on = false; }; }, [page, repeat]);
  const show = (r: boolean) => { setRepeat(r); setPage(0); };
  return <><div className="head"><h1>Customers</h1><p>Each buyer has a number that never changes. We don’t tell you who they are, and we don’t tell them about each other.</p></div>{error && <p role="alert" className="error">{error}</p>}
    {!d ? !error && <p aria-busy>Loading…</p> : d.total === 0 ? <section className="panel"><div className="empty"><h2>No customers yet</h2><p>Your first buyer becomes customer 1. Share your page to find them.</p></div></section> : <>
      <dl className="stats"><div><dt>Customers</dt><dd>{d.total}</dd></div><div><dt>Came back</dt><dd>{d.repeat}</dd></div><div><dt>Share who came back</dt><dd>{Math.round((d.repeat / d.total) * 100)}%</dd></div></dl>
      <section className="panel orders"><div className="chips" role="group" aria-label="Show"><button aria-pressed={!repeat} onClick={() => show(false)}>All</button><button aria-pressed={repeat} onClick={() => show(true)}>Came back</button></div>
        {d.customers.length ? <ul className="rows">{d.customers.map((c) => <li key={c.number}><div><b>Customer {c.number}</b><span>First bought {day(c.firstAt)}{c.orders > 1 && `, last ${day(c.lastAt)}`}</span></div><div style={{ textAlign: "right" }}><b>{inr(c.spentPaise)}</b><span>{c.orders} {c.orders === 1 ? "order" : "orders"}</span></div></li>)}</ul> : <p>Nobody has bought twice yet.</p>}
        {(page > 0 || d.next !== null) && <div className="acts" style={{ justifyContent: "flex-start" }}>{page > 0 && <button className="btn small ghost" onClick={() => setPage(page - 1)}>Newer</button>}{d.next !== null && <button className="btn small ghost" onClick={() => setPage(d.next!)}>Older</button>}</div>}</section></>}
    {d && d.total > 0 && s.brand.status === "approved" && <p className="soft">Returned orders aren’t counted here.</p>}</>;
}
