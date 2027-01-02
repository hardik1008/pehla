"use client";
import type { AdminCampus } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { Field } from "@cashvapas/web-ui/form";
import { useCallback, useEffect, useState } from "react";
import { SITE } from "@/components/bits";
import { useDesk } from "@/components/shell";
export default function Campuses() {
  const { busy, run } = useDesk(), [list, setList] = useState<AdminCampus[]>(), [f, set] = useState({ name: "", city: "", domains: "" });
  const load = useCallback(() => api.adminCampuses().then((r) => setList(r.campuses), () => {}), []);
  useEffect(() => { load(); }, [load]);
  const on = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => set({ ...f, [k]: e.target.value });
  return <><h1>Campuses</h1><p className="lead">People with a verified email on a campus’s domain get campus rates, and their startups appear under its name.</p>
    {list && (list.length ? <ul className="rows">{list.map((c) => <li key={c.id}><div><b>{c.name}</b><span>{c.city}. {c.domains.join(", ")}</span><span><a href={`${SITE}/?campus=${c.slug}`} target="_blank" rel="noopener">Its page in the shop</a></span></div><div><b>{c.people.toLocaleString("en-IN")} people</b><span>{c.startups} {c.startups === 1 ? "startup" : "startups"}</span></div></li>)}</ul> : <p>No campuses yet. Add the first one below.</p>)}
    <h2>Add a campus</h2><form className="offerform" onSubmit={(e) => { e.preventDefault(); run(async () => { await api.addCampus({ name: f.name, city: f.city, domains: f.domains.split(/[\s,]+/).filter(Boolean) }); set({ name: "", city: "", domains: "" }); await load(); }); }}>
      <Field id="c-name" label="Name"><input id="c-name" required maxLength={80} value={f.name} onChange={on("name")} /></Field><Field id="c-city" label="City"><input id="c-city" required maxLength={60} value={f.city} onChange={on("city")} /></Field><Field id="c-dom" label="Email domains" hint="Separate several with commas"><input id="c-dom" required placeholder="campus.edu.in" value={f.domains} onChange={on("domains")} /></Field>
      <button className="btn big wide" disabled={busy}>Add campus</button></form></>;
}
