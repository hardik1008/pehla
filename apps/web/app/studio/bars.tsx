"use client";
import { useState } from "react";
const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
export function DailyBars({ title, noun, data }: { title: string; noun: string; data: { day: string; n: number }[] }) {
  const [at, setAt] = useState<number>(), max = Math.max(1, ...data.map((d) => d.n)), d = at === undefined ? undefined : data[at];
  return <figure className="bars"><figcaption><b>{title}</b><span aria-live="polite">{d ? `${fmt(d.day)}: ${d.n} ${noun}` : `Highest: ${max === 1 && !data.some((x) => x.n) ? 0 : max}`}</span></figcaption>
    <div className="plot" onMouseLeave={() => setAt(undefined)}>{data.map((x, i) => <div key={x.day} onMouseEnter={() => setAt(i)} onClick={() => setAt(i)} className={i === at ? "on" : ""}><i style={{ height: `${(x.n / max) * 100}%` }} /></div>)}</div>
    <div className="axis"><span>{data[0] && fmt(data[0].day)}</span><span>Today</span></div>
    <details><summary>See as a table</summary><div className="scroll"><table><thead><tr><th>Day</th><th>{noun}</th></tr></thead><tbody>{data.filter((x) => x.n).map((x) => <tr key={x.day}><td>{fmt(x.day)}</td><td>{x.n}</td></tr>)}</tbody></table></div></details></figure>;
}
