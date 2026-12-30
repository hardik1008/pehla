"use client";
import { inr, points } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useAsk } from "@/components/ask";
import { when } from "@/components/bits";
import { useDesk } from "@/components/shell";
/** Shoppers swap points for gift cards. We buy each one by hand and send its code. */
export default function Gifts() {
  const { d, busy, run } = useDesk(), ask = useAsk();
  type G = (typeof d.gifts)[number];
  const send = async (g: G) => { const a = await ask({ title: `Send the ${inr(g.amountPaise)} ${g.shop} card`, about: "Buy it first, then enter its code and PIN. Only the shopper can see them. This can’t be undone.", fields: [{ id: "code", label: "Code and PIN" }], yes: "Send it" }); if (a) run(() => api.adminGift(g.id, { status: "sent", code: a.code! })); };
  const back = async (g: G) => { const a = await ask({ title: "Return the points?", about: `${points(g.amountPaise)} go back to their wallet. They see your reason.`, fields: [{ id: "note", label: "Reason" }], yes: "Return points" }); if (a) run(() => api.adminGift(g.id, { status: "failed", note: a.note! })); };
  return <><h1>Gift cards</h1><p className="lead">People swap points for these. Buy each card yourself, then send its code from here.</p>
    {d.gifts.length ? <ul className="rows">{d.gifts.map((g) => <li key={g.id}><div><b>{inr(g.amountPaise)} {g.shop}</b><span>{g.email}, asked {when(g.createdAt)}</span></div><div className="acts"><button className="btn small" disabled={busy} onClick={() => send(g)}>Send code</button><button className="btn small ghost" disabled={busy} onClick={() => back(g)}>Return points</button></div></li>)}</ul> : <p>Nobody is waiting for one.</p>}</>;
}
