"use client";
import { useState } from "react";
export function CodeInput({ value, onChange, dev }: { value: string; onChange: (v: string) => void; dev?: string }) {
  return <><label htmlFor="code">Code</label><input id="code" className="code" required autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} />{dev && <p className="note">Development only: your code is {dev}</p>}</>;
}
export function Switch({ name, about, on, onChange }: { name: string; about: string; on: boolean; onChange: () => void }) {
  return <label className="switch"><span><b>{name}</b><small>{about}</small></span><input type="checkbox" role="switch" checked={on} onChange={onChange} /></label>;
}
export function Copy({ label, value }: { label: string; value: string }) {
  const [ok, setOk] = useState(false);
  return <div className="copy"><input readOnly aria-label={label} value={value} onFocus={(e) => e.target.select()} /><button type="button" className="btn small ghost" onClick={() => navigator.clipboard.writeText(value).then(() => { setOk(true); setTimeout(() => setOk(false), 2000); }, () => {})}>{ok ? "Copied" : "Copy"}</button></div>;
}
export function Field({ id, label, hint, wide, children }: { id: string; label: string; hint?: string; wide?: boolean; children: React.ReactNode }) {
  return <div className={`field ${wide ? "wide" : ""}`}><label htmlFor={id}>{label}</label>{children}{hint && <small>{hint}</small>}</div>;
}
