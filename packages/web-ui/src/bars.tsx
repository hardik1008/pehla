"use client";
import { useState } from "react";
const plain = (n: number) => n.toLocaleString("en-IN");
export function Bars({ title, noun, data, money }: { title: string; noun: string; data: { label: string; n: number }[]; money?: boolean }) {
  const show = (n: number) => money ? `₹${plain(Math.round(n / 100))}` : plain(n);
  const [at, setAt] = useState<number>(), max = Math.max(...data.map((d) => d.n)), d = at === undefined ? undefined : data[at];
  return <figure className="bars"><figcaption><b>{title}</b><span aria-live="polite">{d ? `${d.label}: ${show(d.n)}${money ? "" : ` ${noun}`}` : `Highest: ${show(max)}`}</span></figcaption>
    <div className="plot" onMouseLeave={() => setAt(undefined)}>{data.map((x, i) => <div key={x.label} onMouseEnter={() => setAt(i)} onClick={() => setAt(i)} className={i === at ? "on" : ""}><i style={{ height: `${(x.n / (max || 1)) * 100}%` }} /></div>)}</div>
    <div className="axis"><span>{data[0]?.label}</span><span>{data.at(-1)?.label}</span></div>
    <details><summary>See as a table</summary><div className="scroll"><table><thead><tr><th>When</th><th>{noun}</th></tr></thead><tbody>{data.filter((x) => x.n).map((x) => <tr key={x.label}><td>{x.label}</td><td>{show(x.n)}</td></tr>)}</tbody></table></div></details></figure>;
}
