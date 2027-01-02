"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
type Field = { id: string; label: string; type?: "text" | "number"; min?: number; optional?: boolean; /** A list to choose from, as value and name. */ choices?: readonly (readonly [string, string])[]; value?: string };
type Question = { title: string; about?: string; fields?: Field[]; yes: string };
type Answer = Record<string, string> | null;
const C = createContext<(q: Question) => Promise<Answer>>(async () => null);
/** Asks before something that can't be quietly undone. Resolves to null if they back out. */
export const useAsk = () => useContext(C);
export function AskProvider({ children }: { children: React.ReactNode }) {
  const [q, setQ] = useState<Question>(), done = useRef<(a: Answer) => void>(undefined), box = useRef<HTMLDialogElement>(null);
  const ask = useCallback((x: Question) => new Promise<Answer>((ok) => { done.current = ok; setQ(x); }), []);
  useEffect(() => { if (q) box.current?.showModal(); }, [q]);
  const end = (a: Answer) => { setQ(undefined); done.current?.(a); };
  return <C value={ask}>{children}{q && <dialog ref={box} aria-labelledby="ask" onCancel={(e) => { e.preventDefault(); end(null); }}><form onSubmit={(e) => { e.preventDefault(); end(Object.fromEntries([...new FormData(e.currentTarget)].map(([k, v]) => [k, String(v).trim()]))); }}>
    <h2 id="ask">{q.title}</h2>{q.about && <p>{q.about}</p>}{q.fields?.map((f, i) => <div key={f.id} className="field"><label htmlFor={`ask-${f.id}`}>{f.label}</label>{f.choices ? <select id={`ask-${f.id}`} name={f.id} required={!f.optional} autoFocus={!i} defaultValue={f.value ?? ""}><option value="" disabled={!f.optional}>{f.optional ? "None" : "Choose one"}</option>{f.choices.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select> : <input id={`ask-${f.id}`} name={f.id} defaultValue={f.value} required={!f.optional} autoFocus={!i} type={f.type ?? "text"} min={f.min} step={f.type === "number" ? "any" : undefined} maxLength={300} />}</div>)}
    <button className="btn big">{q.yes}</button><button type="button" className="link" onClick={() => end(null)}>Cancel</button></form></dialog>}</C>;
}
