import type { AdminApproval, BankDay, SystemState } from "@cashvapas/shared";
import { inr } from "@cashvapas/shared";
import type { PoolClient } from "pg";
import { config, isProd } from "./config";
import { pool, q, tx } from "./db";
import { bad, conflict, notFound } from "./errors";
import { emit } from "./events";
import { clearFeedCache } from "./feed-cache";
import { balance, post } from "./ledger";
import { clear, raise } from "./ops";
import { payoutsOn, razorpay, topupsOn } from "./razorpay";
import { fundBrandIn, FRESH, settlePayoutIn, SUSPENDED } from "./rewards";

// ---------- A second person for large payments ----------
type Kind = "brand.fund" | "payout.settle" | "takeout.settle";
/** Other people who could agree. Someone without a passkey can't open the admin app on a real server, so they don't count. */
const OTHERS = `select count(*) n from users u where u.id <> $1 and u.blocked_at is null and u.deleted_at is null and (u.staff = 'admin' or u.email = any($2)) ${isProd ? "and exists (select 1 from passkeys p where p.user_id = u.id)" : ""}`;
const DO: Record<Kind, (c: PoolClient, target: string, amount: number, d: any, actor: string) => Promise<unknown>> = {
  "brand.fund": (c, id, amount, d, actor) => fundBrandIn(c, id, amount, d.reference, actor),
  "payout.settle": (c, id, _a, d, actor) => settlePayoutIn(c, id, d.status, d.reference, actor),
  "takeout.settle": (c, id, _a, d, actor) => settleTakeoutIn(c, id, d.status, d.reference, actor),
};
/** Does a payment someone typed in, or keeps it for a second person when it's large. With nobody else to ask, it goes through and says so in the record. */
export async function payByHand(c: PoolClient, kind: Kind, target: string, amount: number, data: { reference: string; status?: string }, actor: string): Promise<{ waiting: boolean }> {
  const large = amount >= config.SECOND_PERSON_FROM_PAISE && data.status !== "failed";
  if (large) {
    const alone = !(await q(c, OTHERS, [actor, config.ADMIN_EMAILS]))[0].n;
    if (!alone) {
      const made = await c.query("insert into approvals (kind, target, amount_paise, data, asked_by) values ($1,$2,$3,$4,$5) on conflict do nothing", [kind, target, amount, data, actor]);
      if (!made.rowCount) throw conflict("already_asked", "This is already waiting for a second person. They’ll find it under To approve.");
      await c.query("insert into audit_log (actor_id, action, target, data) values ($1,'approval.asked',$2,$3)", [actor, target, { kind, amount, reference: data.reference }]);
      return { waiting: true };
    }
    await c.query("insert into audit_log (actor_id, action, target, data) values ($1,'approval.alone',$2,$3)", [actor, target, { kind, amount }]);
  }
  await DO[kind](c, target, amount, data, actor);
  return { waiting: false };
}
export async function decideApproval(id: string, yes: boolean, actor: string) {
  await tx(async (c) => {
    const [a] = await q(c, "select * from approvals where id = $1 for update", [id]);
    if (!a) throw notFound();
    if (a.status !== "waiting") throw conflict("decided", "Someone has already decided this.");
    // The person who asked may take it back, but never say yes to themselves.
    if (a.asked_by === actor && yes) throw conflict("same_person", "You entered this payment, so someone else has to approve it.");
    if (a.asked_by === actor) await c.query("delete from approvals where id = $1", [id]);
    else await c.query("update approvals set status = $2, decided_by = $3, decided_at = now() where id = $1", [id, yes ? "approved" : "refused", actor]);
    await c.query("insert into audit_log (actor_id, action, target, data) values ($1,$2,$3,$4)", [actor, yes ? "approval.given" : "approval.refused", a.target, { kind: a.kind, amount: a.amount_paise, reference: a.data.reference }]);
    if (yes) await DO[a.kind as Kind](c, a.target, a.amount_paise, a.data, actor);
  });
  clearFeedCache();
}
export const approvals = (me: string): Promise<AdminApproval[]> => q(pool, `select a.id, a.kind, a.amount_paise "amountPaise", a.data->>'reference' reference, a.created_at "createdAt", u.email by, a.asked_by = $1 mine,
    coalesce((select name from brands where id = a.target), (select b.name from takeouts t join brands b on b.id = t.brand_id where t.id = a.target), (select coalesce(x.email, x.phone, 'Deleted account') from payouts p join users x on x.id = p.user_id where p.id = a.target)) who
  from approvals a join users u on u.id = a.asked_by where a.status = 'waiting' order by a.created_at limit 100`, [me]);

// ---------- Money going back to a startup ----------
/** What a startup can take out: nothing from a payment that may still be taken back, and nothing that customers at its stall are waiting on. */
export async function spare(c: Parameters<typeof q>[0], brandId: string): Promise<{ sparePaise: number; freshPaise: number }> {
  const [r] = await q(c, `select ${FRESH("$1::uuid")}::bigint fresh, (select coalesce(sum(least(o.amount_paise, k.order_cap_paise) * (k.user_bps + k.sharer_bps + k.platform_bps) / 10000 + 3), 0)::bigint from orders o join clicks k on k.id = o.click_id where o.brand_id = $1 and o.status = 'waiting')
      + (select coalesce(sum(least(m.amount_paise, k.order_cap_paise) * (k.user_bps + k.sharer_bps + k.platform_bps) / 10000 + 3), 0)::bigint from missing_orders m join clicks k on k.id = m.click_id where m.brand_id = $1 and m.conversion_id is null and m.status in ('open','escalated')) promised`, [brandId]);
  return { sparePaise: Math.max(0, (await balance(c, "brand_funds", brandId)) - r.fresh - r.promised), freshPaise: r.fresh };
}
export async function askTakeout(brandId: string, userId: string, r: { key: string; amountPaise: number; upi: string }): Promise<{ id: string }> {
  return tx(async (c) => {
    await c.query("select pg_advisory_xact_lock(hashtextextended($1, 23))", [brandId]);
    const [old] = await q(c, "select id, amount_paise, upi from takeouts where brand_id = $1 and key = $2", [brandId, r.key]);
    if (old) { if (old.amount_paise !== r.amountPaise || old.upi !== r.upi) throw conflict("key_reused", "That request was already used for a different amount."); return { id: old.id }; }
    const [b] = await q(c, "select status from brands where id = $1", [brandId]);
    if (b.status === "suspended") throw SUSPENDED();
    if ((await q(c, "select 1 from takeouts where brand_id = $1 and status = 'requested'", [brandId])).length) throw conflict("waiting", "You already asked for some money back. We’ll send that first.");
    await c.query("select 1 from accounts where kind = 'brand_funds' and owner_id = $1 for update", [brandId]);
    const { sparePaise } = await spare(c, brandId);
    if (r.amountPaise > sparePaise) throw bad("insufficient", `You can take out up to ${inr(sparePaise)} right now.`);
    const [t] = await q(c, "insert into takeouts (brand_id, asked_by, key, amount_paise, upi) values ($1,$2,$3,$4,$5) returning id", [brandId, userId, r.key, r.amountPaise, r.upi]);
    await post(c, `takeout:${t.id}`, [{ kind: "brand_funds", owner: brandId, amount: -r.amountPaise }, { kind: "payout_clearing", amount: r.amountPaise }]);
    return { id: t.id as string };
  });
}
export async function settleTakeoutIn(c: PoolClient, id: string, status: "paid" | "failed", reference: string, actor: string) {
  const [t] = await q(c, "select t.*, b.name from takeouts t join brands b on b.id = t.brand_id where t.id = $1 for update of t", [id]);
  if (!t) throw notFound();
  if (t.status !== "requested") throw conflict("settled", "This was already settled.");
  await c.query("update takeouts set status = $2, reference = $3, settled_at = now() where id = $1", [id, status, reference]);
  await post(c, `takeout-settle:${id}`, [{ kind: "payout_clearing", amount: -t.amount_paise }, status === "paid" ? { kind: "external", amount: t.amount_paise } : { kind: "brand_funds", owner: t.brand_id, amount: t.amount_paise }]);
  if (status === "paid") await emit(c, "takeout.paid", id, t.asked_by, { brand: t.name, paise: t.amount_paise, upi: t.upi }); else await emit(c, "takeout.failed", id, t.asked_by, { brand: t.name, paise: t.amount_paise, why: reference });
  await c.query("insert into audit_log (actor_id, action, target, data) values ($1,$2,$3,$4)", [actor, `takeout.${status}`, t.brand_id, { reference, amount: t.amount_paise }]);
}

// ---------- Our books against the payment company's ----------
const PAGE = 100;
async function everything(path: string): Promise<any[]> {
  const all: any[] = [];
  for (let skip = 0; ; skip += PAGE) {
    const { items } = await razorpay("GET", `${path}&count=${PAGE}&skip=${skip}`);
    all.push(...(items ?? []));
    if ((items ?? []).length < PAGE) return all;
    if (skip > 50_000) throw new Error("too many payments in one day to compare");
  }
}
const one = (path: string) => razorpay("GET", path).catch((e) => { if (e.status === 404 || e.status === 400) return null; throw e; });
/** Compares one Indian day. It only reads on their side and never changes a balance here: a person decides what each difference means. */
export async function matchBank(day: string) {
  const start = Math.floor(Date.parse(`${day}T00:00:00+05:30`) / 1000), end = start + 86400, span = `from=${start}&to=${end - 1}`, problems: BankDay["problems"] = [];
  const say = (what: string, id: string) => problems.push({ what, id });
  const [theirs, ours, sent, paid, settled] = await Promise.all([
    everything(`/payments?${span}`), q(pool, "select t.*, b.name from topups t join brands b on b.id = t.brand_id where t.status = 'paid' and t.paid_at >= to_timestamp($1) and t.paid_at < to_timestamp($2)", [start, end]),
    payoutsOn ? everything(`/payouts?account_number=${encodeURIComponent(config.RAZORPAYX_ACCOUNT!)}&${span}`) : [], q(pool, "select * from payouts where settled_by = 'provider' and status = 'paid' and settled_at >= to_timestamp($1) and settled_at < to_timestamp($2)", [start, end]),
    everything(`/settlements?${span}`)]);
  const captured = theirs.filter((p) => p.status === "captured" || p.status === "refunded"), known = new Map((await q(pool, "select payment_id, amount_paise, returned_paise from topups where payment_id = any($1)", [captured.map((p) => p.id)])).map((t) => [t.payment_id, t]));
  for (const p of captured) {
    const t = known.get(p.id);
    if (!t) say(`They took a payment of ${inr(p.amount)} that we never credited to a startup.`, p.id);
    else if (t.amount_paise !== p.amount) say(`We credited ${inr(t.amount_paise)}, but the payment was ${inr(p.amount)}.`, p.id);
    else if ((p.amount_refunded ?? 0) > t.returned_paise) say(`They sent back ${inr(p.amount_refunded)}, but only ${inr(t.returned_paise)} left the startup’s funds.`, p.id);
  }
  // Paid near midnight, a payment can be on the other day's list, so ask for it by name before worrying.
  const listed = new Set(captured.map((p) => p.id));
  for (const t of ours) if (!listed.has(t.payment_id)) { const p = await one(`/payments/${encodeURIComponent(t.payment_id)}`); if (!p || !["captured", "refunded"].includes(p.status) || p.amount !== t.amount_paise) say(`We credited ${t.name} with ${inr(t.amount_paise)}, but they have no matching payment.`, t.payment_id); }
  const went = sent.filter((p) => p.status === "processed"), mine = new Map((await q(pool, "select id::text, amount_paise, status from payouts where id::text = any($1)", [went.map((p) => String(p.reference_id))])).map((p) => [p.id, p]));
  for (const p of went) {
    const w = mine.get(String(p.reference_id));
    if (!w) say(`They sent ${inr(p.amount)} that isn’t one of our withdrawals.`, p.id);
    else if (w.amount_paise !== p.amount) say(`They sent ${inr(p.amount)} for a withdrawal of ${inr(w.amount_paise)}.`, p.id);
    else if (w.status !== "paid") say(`They sent ${inr(p.amount)}, but we show that withdrawal as ${w.status === "failed" ? "failed" : "not sent yet"}.`, p.id);
  }
  const gone = new Set(went.map((p) => p.id));
  for (const w of paid) if (!gone.has(w.provider_id)) { const p = await one(`/payouts/${encodeURIComponent(w.provider_id)}`); if (!p || p.status !== "processed" || p.amount !== w.amount_paise) say(`We show ${inr(w.amount_paise)} as sent, but they don’t.`, w.provider_id); }
  await pool.query(`insert into bank_days (day, payments, payouts, settled_paise, problems) values ($1,$2,$3,$4,$5) on conflict (day) do update set payments = excluded.payments, payouts = excluded.payouts, settled_paise = excluded.settled_paise, problems = excluded.problems, checked_at = now()`,
    [day, captured.length, went.length, settled.filter((s) => s.status === "processed").reduce((n, s) => n + s.amount, 0), JSON.stringify(problems)]);
  if (problems.length) await raise(`bank:${day}`, `Our books and Razorpay’s differ for ${day}`, `${problems.length} to look at under Bank match. Pause withdrawals if money has gone somewhere you don’t recognise.`); else await clear(`bank:${day}`);
  return problems;
}
/** Every finished day is compared once, and any from the last week that were missed. */
export async function matchBankDays(): Promise<number> {
  if (!topupsOn) return 0;
  const due = await q(pool, `select to_char(d, 'YYYY-MM-DD') as "day" from generate_series((now() at time zone 'Asia/Kolkata' - interval '2 hours')::date - 7, (now() at time zone 'Asia/Kolkata' - interval '2 hours')::date - 1, interval '1 day') d where not exists (select 1 from bank_days b where b.day = d::date) order by 1`);
  for (const { day } of due) await matchBank(day);
  return due.length;
}
export const bankDays = (): Promise<BankDay[]> => q(pool, `select to_char(day, 'YYYY-MM-DD') "day", payments, payouts, settled_paise "settledPaise", problems, checked_at "checkedAt" from bank_days order by day desc limit 31`);

// ---------- Is everything running? ----------
export async function systemState(jobs: [string, number][]): Promise<SystemState> {
  const t = Date.now(); await pool.query("select 1"); const dbMs = Date.now() - t;
  const [beats, [w]] = await Promise.all([q(pool, "select name, at from heartbeats"), q(pool, `select (select count(*) from deliveries where status = 'waiting' and next_at < now() - interval '5 minutes') late, (select count(*) from deliveries d join events e on e.id = d.event_id where d.status = 'dead' and e.created_at > now() - interval '7 days') dead,
    (select count(*) from inbound where outcome = 'rejected' and created_at > now() - interval '1 day') rejected, pg_database_size(current_database())::bigint size, (select count(*) from pg_stat_activity where datname = current_database()) conns`)]);
  const at = new Map(beats.map((b) => [b.name, b.at as Date]));
  return { dbMs, dbBytes: w.size, connections: w.conns, lateMessages: w.late, deadMessages: w.dead, rejectedOrders: w.rejected, backupAt: (at.get("backup") as any) ?? null, offsiteAt: (at.get("offsite") as any) ?? null, restoredAt: (at.get("restore") as any) ?? null, bankMatch: topupsOn,
    jobs: jobs.map(([name, every]) => { const last = at.get(`job:${name}`); return { name, at: (last as any) ?? null, late: !last || Date.now() - +last > Math.max(every * 3, 300) * 1000 }; }) };
}
export const beat = (name: string) => pool.query("insert into heartbeats (name) values ($1) on conflict (name) do update set at = now()", [name]);
/** Someone looked up personal details. What they typed isn't kept, only whose details they saw. */
export const looked = (c: Parameters<typeof q>[0], actor: string, what: "people.viewed" | "orders.viewed" | "tickets.viewed" | "risk.viewed", ids: string[]) => ids.length ? q(c, "insert into audit_log (actor_id, action, target, data) values ($1,$2,$3,$4)", [actor, what, ids[0], { count: ids.length, ids }]) : null;
