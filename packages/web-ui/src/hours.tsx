"use client";
import { DAYS, hoursLines, type Hours } from "@cashvapas/shared";
/** Opening hours, a row a day. Null means they haven't said, which is not the same as closed. */
export function HoursField({ value, set }: { value: Hours | null; set: (h: Hours | null) => void }) {
  if (!value) return <div><p className="soft">No hours set, so shoppers don’t see any.</p><button type="button" className="btn small ghost" onClick={() => set(DAYS.map(() => ["09:00", "18:00"]))}>Add opening hours</button></div>;
  const put = (i: number, d: Hours[number]) => set(value.map((x, k) => (k === i ? d : x)));
  return <div><ul className="week">{DAYS.map((name, i) => { const d = value[i]; return <li key={name}><label><input type="checkbox" checked={!!d} onChange={(e) => put(i, e.target.checked ? ["09:00", "18:00"] : null)} />{name}</label>{d ? <div className="span"><input type="time" required aria-label={`${name}, opens`} value={d[0]} onChange={(e) => put(i, [e.target.value, d[1]])} /><span>to</span><input type="time" required aria-label={`${name}, closes`} value={d[1]} onChange={(e) => put(i, [d[0], e.target.value])} /></div> : <span className="soft">Closed</span>}</li>; })}</ul>
    <div className="acts" style={{ justifyContent: "flex-start" }}><button type="button" className="btn small ghost" onClick={() => set(DAYS.map(() => value[0] ?? null))}>Same as Monday every day</button><button type="button" className="link" onClick={() => set(null)}>Remove hours</button></div></div>;
}
export const HoursList = ({ hours }: { hours: Hours }) => <dl className="hours">{hoursLines(hours).map(([d, t]) => <div key={d}><dt>{d}</dt><dd>{t}</dd></div>)}</dl>;
