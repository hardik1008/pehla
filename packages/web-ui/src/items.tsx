"use client";
import { inr, type Basket, type BillGood } from "@cashvapas/shared";
import { imageUrl } from "./art";
/** A menu to pick from. `only` is an offer's chosen items: the rest can't go on the same bill. */
export function ItemPicker({ goods, basket, set, only }: { goods: BillGood[]; basket: Basket; set: (b: Basket) => void; only?: string[] }) {
  const list = only?.length ? goods.filter((g) => only.includes(g.id)) : goods, heads = [...new Set(list.map((g) => g.section))];
  const put = (id: string, n: number) => set({ ...basket, [id]: Math.max(0, Math.min(99, n)) });
  return <div className="goodspick">{heads.map((h) => <section key={h} aria-label={h || "Items"}>{h && <h3>{h}</h3>}<ul>{list.filter((g) => g.section === h).map((g) => { const n = basket[g.id] ?? 0; return <li key={g.id}>{g.photo && <img src={imageUrl(g.photo, true)} alt="" width={52} height={52} loading="lazy" />}<div><b>{g.name}</b><span>{inr(g.pricePaise)}</span></div>
    {n ? <div className="count2"><button type="button" aria-label={`One less ${g.name}`} onClick={() => put(g.id, n - 1)}>−</button><output aria-label={`${g.name}, how many`}>{n}</output><button type="button" aria-label={`One more ${g.name}`} onClick={() => put(g.id, n + 1)}>+</button></div> : <button type="button" className="btn small ghost" aria-label={`Add ${g.name}`} onClick={() => put(g.id, 1)}>Add</button>}</li>; })}</ul></section>)}</div>;
}
/** What's on an order, and how much of it has been handed over. */
export const ItemLines = ({ items }: { items: { name: string; qty: number; pricePaise: number; handed?: number }[] }) => <ul className="lines">{items.map((i, k) => <li key={k}><span>{i.qty} × {i.name}{i.handed !== undefined && i.handed > 0 && i.handed < i.qty && <small> ({i.handed} handed over)</small>}</span><span>{inr(i.pricePaise * i.qty)}</span></li>)}</ul>;
