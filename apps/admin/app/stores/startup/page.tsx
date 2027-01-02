"use client";
import { CATEGORIES, inr, splitOrder } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useConfirm } from "@cashvapas/web-ui/confirm";
import { Field } from "@cashvapas/web-ui/form";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAsk } from "@/components/ask";
import { useDesk } from "@/components/shell";
const bp = (s: string) => Math.round(+s * 100);
/** For startups the team signs up in person. The founder owns it from their first sign-in. */
export default function NewStartup() {
  const guard = useConfirm(), ask = useAsk(), { d, run, can } = useDesk(), router = useRouter(), [fee, setFee] = useState<number>(), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [f, set] = useState({ email: "", name: "", tagline: "", category: "food", site: "", story: "", title: "Cashback on every order", pub: "10", mem: "15", shr: "5", cap: "5000", hold: "14", budget: "10000", details: "", amount: "", ref: "" });
  useEffect(() => { api.studio().then((s) => setFee(s.pricing.feeBps), () => {}); }, []);
  const on = (k: keyof typeof f) => (e: React.ChangeEvent<any>) => set({ ...f, [k]: e.target.value });
  const input = (k: keyof typeof f, label: string, hint?: string, p: React.InputHTMLAttributes<HTMLInputElement> = {}, wide = false) => <Field id={k} label={label} hint={hint} wide={wide}><input id={k} required value={f[k]} onChange={on(k)} {...p} /></Field>;
  const num = (min: number, max: number) => ({ type: "number", min, max, step: "any" }), paid = !!(f.amount || f.ref.trim());
  const cost = fee === undefined ? null : splitOrder(1000_00, { userBps: bp(f.mem), sharerBps: bp(f.shr), platformBps: fee, orderCapPaise: Math.max(1, bp(f.cap)) }).cost;
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError("");
    if (!await ask({ title: `Add ${f.name.trim()}?`, about: `Whoever signs in with ${f.email.trim()} will run it, so check the spelling. We’ll email them now.`, yes: "Add startup" })) return;
    setBusy(true);
    try {
      const r = await guard(() => api.addStartup({ email: f.email, brand: { name: f.name, tagline: f.tagline, story: f.story, category: f.category, palette: d.brands.length % 6, websiteUrl: f.site.trim() },
        offer: { title: f.title, details: f.details, landingUrl: f.site.trim(), publicBps: bp(f.pub), memberBps: bp(f.mem), sharerBps: bp(f.shr), orderCapPaise: bp(f.cap), holdDays: +f.hold, budgetPaise: bp(f.budget) },
        funds: paid ? { amountPaise: bp(f.amount), reference: f.ref } : null }));
      await run(async () => {}); router.push(`/stores/${r.id}`);
    } catch (x) { setError((x as Error).message); setBusy(false); }
  }
  return <><h1>Add a startup</h1><p className="lead">For founders you sign up yourself. They sign in with their email and it’s already theirs. Shoppers see it once the founder connects their store and it has funds.</p>
    <form onSubmit={submit}>
      <h2>The startup</h2><div className="offerform">
        {input("email", "Founder’s email", "They’ll sign in with this", { type: "email", maxLength: 200, autoComplete: "off" })}{input("name", "Startup name", undefined, { minLength: 2, maxLength: 40 })}
        <Field id="category" label="Category"><select id="category" value={f.category} onChange={on("category")}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        {input("tagline", "What they sell, in one line", undefined, { minLength: 5, maxLength: 80 }, true)}{input("site", "Where people order", "Their website, Instagram or WhatsApp link", { type: "url", placeholder: "https://" }, true)}
        <Field id="story" label="Their story" hint="Optional. They can write it later" wide><textarea id="story" rows={3} maxLength={1500} value={f.story} onChange={on("story")} /></Field></div>
      <h2>The offer you agreed</h2><div className="offerform">
        {input("title", "Title", undefined, { minLength: 5, maxLength: 80 }, true)}
        {input("pub", "Cashback %", "For everyone", num(1, 70))}{input("mem", "Campus rate %", "For verified campus emails", num(1, 70))}{input("shr", "Sharing reward %", "For whoever sent the buyer", num(0, 70))}
        {input("cap", "Counts on the first ₹", "Limits their cost on big orders", num(100, 1e7))}{input("hold", "Return window, days", "Cashback unlocks after this", { ...num(0, 90), step: 1 })}{input("budget", "Total budget ₹", "The offer hides when it’s used up", num(500, 1e8))}
        <Field id="details" label="Terms" hint="Optional. What counts and what doesn’t" wide><textarea id="details" rows={2} maxLength={600} value={f.details} onChange={on("details")} /></Field>
        {cost !== null && <p className="note wide">On a ₹1,000 order they’d pay at most {inr(cost)}, including Cashvapas’s {fee! / 100}% fee.</p>}</div>
      {can("money") && <><h2>Money received</h2><p>Optional. Fill this in only after it’s in your bank. You can also add funds later.</p></>}<div className="offerform">
        {can("money") && <>{input("amount", "Amount ₹", undefined, { ...num(1, 1e8), required: paid })}{input("ref", "Bank reference", "Each one counts once", { required: paid, minLength: 4, maxLength: 80, autoComplete: "off" })}</>}
        {error && <p role="alert" className="error wide">{error}</p>}<button className="btn big wide" disabled={busy}>{busy ? "Adding…" : "Add startup"}</button></div>
    </form></>;
}
