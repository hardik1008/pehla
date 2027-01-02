import type { PoolClient } from "pg";
import type { PayoutFlag } from "@cashvapas/shared";
import { config } from "./config";
import { pool, q, tx } from "./db";
import { bad, conflict, HttpError, notFound } from "./errors";
import { emit } from "./events";
import { balance, post } from "./ledger";
import { clear, raise } from "./ops";
import { PayError, payoutsOn, razorpay, topupsOn } from "./razorpay";
import { settle } from "./rewards";
import { clearFeedCache } from "./feed-cache";

// ---------- Top-ups ----------
export async function startTopup(brandId: string, userId: string, amount: number): Promise<{ id: string; url: string }> {
  if (!topupsOn) throw conflict("no_topups", "Online top-ups aren’t switched on yet. Contact the Cashvapas team.");
  const [b] = await q(pool, "select name from brands where id = $1", [brandId]);
  const [t] = await q(pool, "insert into topups (brand_id, user_id, amount_paise) values ($1,$2,$3) returning id", [brandId, userId, amount]);
  try {
    const l = await razorpay("POST", "/payment_links", JSON.stringify({
      amount, currency: "INR", accept_partial: false, expire_by: Math.floor(Date.now() / 1000) + 3600, reference_id: t.id, description: "Funds for your startup on Cashvapas",
      customer: { name: b.name }, notify: { sms: false, email: false }, reminder_enable: false, callback_url: `${config.BUSINESS_ORIGIN}/money?topup=${t.id}`, callback_method: "get" }));
    await pool.query("update topups set link_id = $2 where id = $1", [t.id, l.id]);
    return { id: t.id, url: l.short_url };
  } catch (e) {
    await pool.query("update topups set status = 'closed' where id = $1", [t.id]);
    if (!(e instanceof PayError)) throw e;
    await raise("topup.start", "Founders can’t add money", e.message);
    throw new HttpError(502, "payment_down", "We couldn’t open the payment page. You haven’t been charged. Try again in a few minutes.");
  }
}
/** The only way a top-up is credited, whoever noticed it: their message, our check, or the founder coming back. */
async function creditTopup(l: any, payment: { id?: string; fee?: number }) {
  return tx(async (c) => {
    const [t] = await q(c, "select t.*, b.name, b.owner_id from topups t join brands b on b.id = t.brand_id where t.link_id = $1 for update of t", [String(l.id)]);
    if (!t) return false;
    if (t.status === "paid") return true;
    if (l.currency !== "INR" || l.amount_paid !== t.amount_paise || !payment.id) { await raise(`topup:${t.id}`, "A top-up doesn’t match what we asked for", `Payment link ${l.id}. Nothing was credited.`, c); return false; }
    await c.query("update topups set status = 'paid', payment_id = $2, fee_paise = $3, paid_at = now() where id = $1", [t.id, payment.id, Number(payment.fee) || 0]);
    await post(c, `topup:${t.id}`, [{ kind: "external", amount: -t.amount_paise }, { kind: "brand_funds", owner: t.brand_id, amount: t.amount_paise }]);
    await emit(c, "brand.topped_up", t.id, t.user_id, { brand: t.name, paise: t.amount_paise });
    return true;
  }).then((ok) => { clearFeedCache(); return ok; });
}
export async function checkTopup(id: string): Promise<string> {
  const [t] = await q(pool, "select status, link_id, created_at < now() - interval '2 hours' as old from topups where id = $1", [id]);
  if (!t) throw notFound();
  if (t.status !== "open" || !t.link_id) return t.status;
  const l = await razorpay("GET", `/payment_links/${encodeURIComponent(t.link_id)}`), p = [l.payments].flat().find((x: any) => x && ["captured", "paid"].includes(x.status));
  if (l.status === "paid") return (await creditTopup(l, { id: p?.payment_id ?? p?.id, fee: p?.fee })) ? "paid" : "open";
  if (["expired", "cancelled"].includes(l.status) || t.old) { await pool.query("update topups set status = 'closed' where id = $1 and status = 'open'", [id]); return "closed"; }
  return "open";
}
/** In case their message never reached us. */
export async function checkTopups() {
  const due = await q(pool, "update topups set next_check_at = now() + interval '10 minutes' where id in (select id from topups where status = 'open' and link_id is not null and next_check_at <= now() order by next_check_at limit 10 for update skip locked) returning id");
  for (const t of due) await checkTopup(t.id);
  return due.length;
}
/** Money we were paid went back: a refund, or a payment the bank took back. */
async function takeBack(ref: string, paymentId: string, amount: number) {
  if (!Number.isSafeInteger(amount) || amount <= 0) return;
  await tx(async (c) => {
    const [t] = await q(c, "select t.*, b.name, b.owner_id from topups t join brands b on b.id = t.brand_id where t.payment_id = $1 for update of t", [paymentId]);
    if (!t) return raise(`back:${ref}`, "A payment we don’t know was refunded", `Payment ${paymentId}. If it was a top-up, take the money out of that startup’s funds.`, c);
    if (!(await post(c, `takeback:${ref}`, [{ kind: "brand_funds", owner: t.brand_id, amount: -amount }, { kind: "external", amount }]))) return;
    await c.query("update topups set returned_paise = returned_paise + $2 where id = $1", [t.id, amount]);
    await raise(`back:${ref}`, `${t.name}’s top-up was taken back`, `₹${amount / 100} left its funds. If it now owes us, its cashback waits until it pays.`, c);
  });
  clearFeedCache();
}

// ---------- Withdrawals ----------
/** Reasons a person should look before money leaves. None of them blocks anyone by itself. */
export async function payoutFlags(c: PoolClient, userId: string, id: string, amount: number, upi: string): Promise<PayoutFlag[]> {
  const [r] = await q(c, `select
    exists (select 1 from payouts where lower(upi) = lower($3) and user_id <> $1) shared,
    (select coalesce(sum(amount_paise),0)::bigint from payouts where user_id = $1 and id <> $2 and status <> 'failed' and created_at > now() - interval '1 day') today,
    (select count(*) from conversions where user_id = $1) orders, (select count(*) from conversions where user_id = $1 and status = 'reversed') back,
    (select count(*) from missing_orders where user_id = $1 and status = 'approved' and (auto or unanswered) and created_at > now() - interval '90 days') reports, (select created_at > now() - interval '7 days' from users where id = $1) fresh,
    (select count(*) from conversions where sharer_id = $1 and status <> 'reversed') shares, (select count(distinct user_id) from conversions where sharer_id = $1 and status <> 'reversed') friends`, [userId, id, upi]);
  const f: PayoutFlag[] = [];
  if (r.shared) f.push("shared_upi");
  if (amount + r.today >= config.REVIEW_FROM_PAISE) f.push("large");
  if (r.orders >= 4 && r.back * 2 >= r.orders) f.push("returns");
  if (r.reports >= 3) f.push("reports");
  if (r.shares >= 5 && r.friends <= 2) f.push("sharing");
  if (r.fresh) f.push("new_account");
  return f;
}
export const payoutsPaused = async () => (await q(pool, "select value from settings where key = 'payouts_paused'"))[0]?.value === true;
const GOOD = "processed", LOST = ["failed", "reversed", "rejected", "cancelled"];
/** What the payment company says about one withdrawal. Its messages can repeat or arrive in any order. */
export async function payoutNews(p: { id?: string; reference_id?: string; status?: string; amount?: number; utr?: string | null; fees?: number; status_details?: { description?: string } | null }) {
  if (!p?.id || !/^[0-9a-f-]{36}$/.test(p.reference_id ?? "")) return;
  await tx(async (c) => {
    const [r] = await q(c, "select * from payouts where id = $1 for update", [p.reference_id]);
    if (!r) return;
    if (r.amount_paise !== p.amount || (r.provider_id && r.provider_id !== p.id)) return raise(`payout:${r.id}`, "A withdrawal doesn’t match what we sent", `Ours is ${r.id}, theirs is ${p.id}. Check both before paying anyone.`, c);
    const why = p.status_details?.description?.slice(0, 300) ?? null;
    await c.query("update payouts set provider_id = $2, fee_paise = greatest(fee_paise, $3), first_sent_at = coalesce(first_sent_at, now()) where id = $1", [r.id, p.id, Number(p.fees) || 0]);
    if (p.status === GOOD) {
      if (r.status === "requested") await settle(c, r, "paid", p.utr ?? p.id!, "provider");
      else if (r.status === "paid") { if (p.utr) await c.query("update payouts set reference = $2 where id = $1", [r.id, p.utr]); }
      else if (r.settled_by === "team") await raise(`payout:${r.id}`, "Someone may have been paid twice", `Withdrawal ${r.id} was marked as failed by hand, but the payment company says it arrived.`, c);
    } else if (LOST.includes(p.status!)) {
      if (r.status === "requested") await settle(c, r, "failed", why ?? p.status!, "provider");
      else if (r.status === "paid" && r.settled_by === "provider") {
        // It said "arrived", and days later the bank sent it back. Rare, but the money is theirs again.
        await c.query("update payouts set status = 'failed', reference = $2 where id = $1", [r.id, why ?? p.status]);
        await post(c, `unsettle:${r.id}`, [{ kind: "external", amount: -r.amount_paise }, { kind: "user_available", owner: r.user_id, amount: r.amount_paise }]);
        await emit(c, "payout.failed", r.id, r.user_id, { paise: r.amount_paise, upi: r.upi });
      }
    } else if (r.status === "requested") await c.query("update payouts set stage = 'sent', problem = $2, next_at = now() + interval '1 hour' where id = $1", [r.id, why]);
  });
}
const stuck = async (id: string, why: string) => {
  if ((await pool.query("update payouts set stage = 'stuck', problem = $2 where id = $1 and status = 'requested' and stage = 'queued'", [id, why])).rowCount) await raise(`payout:${id}`, "A withdrawal needs you", why);
};
export async function sendPayouts(limit = 5): Promise<number> {
  if (!payoutsOn || (await payoutsPaused())) return 0;
  // Counted before sending, so we always know one may be out there.
  const due = await q(pool, `update payouts p set attempts = p.attempts + 1, first_sent_at = coalesce(p.first_sent_at, now()), next_at = now() + interval '2 minutes'
    from (select id from payouts where status = 'requested' and stage = 'queued' and next_at <= now() order by created_at limit $1 for update skip locked) d where p.id = d.id
    returning p.*, p.first_sent_at < now() - interval '20 hours' as old`, [limit]);
  await Promise.all(due.map(async (p) => {
    if (p.old) return stuck(p.id, "We tried for most of a day without a clear answer. Look it up at Razorpay by its reference before paying it.");
    // Must be exactly the same every time, or their protection against paying twice refuses it.
    const body = JSON.stringify({ account_number: config.RAZORPAYX_ACCOUNT, amount: p.amount_paise, currency: "INR", mode: "UPI", purpose: "cashback",
      fund_account: { account_type: "vpa", vpa: { address: p.upi }, contact: { name: "Cashvapas shopper", type: "customer", reference_id: p.user_id } },
      queue_if_low_balance: true, reference_id: p.id, narration: "Cashvapas cashback" });
    try {
      const r = await razorpay("POST", "/payouts", body, { "X-Payout-Idempotency": p.id });
      await payoutNews({ ...r, reference_id: p.id });
      await clear("payouts.refused");
    } catch (e) {
      if (!(e instanceof PayError)) throw e;
      if (e.status === 400 && p.attempts === 1 && /vpa/i.test(`${e.field} ${e.message}`)) return tx(async (c) => { const [r] = await q(c, "select * from payouts where id = $1 for update", [p.id]); if (r.status === "requested") await settle(c, r, "failed", e.message, "provider"); });
      if (e.status === 400 || e.status === 404 || e.status === 409 || e.status === 422) return stuck(p.id, `Razorpay refused it: ${e.message}`);
      // Wrong keys, a server that isn't on their list, too fast, or trouble on their side. Nobody's money moved for the first three.
      if (e.status === 401 || e.status === 403) await raise("payouts.refused", "Razorpay won’t accept our withdrawals", `${e.message} Check the keys and the allowed server addresses. We keep trying.`);
      else if (p.attempts >= 5) await raise("payouts.refused", "Withdrawals aren’t getting through", e.message);
      await pool.query("update payouts set problem = $2, next_at = now() + make_interval(secs => $3) where id = $1 and status = 'requested'", [p.id, e.message, Math.min(30 * 2 ** p.attempts, 3600)]);
    }
  }));
  return due.length === limit ? due.length : 0;
}
/** Asks about withdrawals that have gone quiet, in case a message never reached us. */
export async function checkPayouts() {
  if (!payoutsOn) return 0;
  const due = await q(pool, "update payouts set next_at = now() + interval '3 hours' where id in (select id from payouts where status = 'requested' and stage = 'sent' and provider_id is not null and next_at <= now() order by next_at limit 10 for update skip locked) returning id, provider_id");
  for (const p of due) await payoutNews({ ...(await razorpay("GET", `/payouts/${encodeURIComponent(p.provider_id)}`)), reference_id: p.id });
  return due.length;
}
export async function razorpayEvent(body: any) {
  const e = (k: string) => body?.payload?.[k]?.entity;
  switch (body?.event) {
    case "payment_link.paid": return void await creditTopup(e("payment_link") ?? {}, e("payment") ?? {});
    case "refund.processed": { const r = e("refund"); return r && takeBack(r.id, r.payment_id, r.amount); }
    case "payment.dispute.lost": { const d = e("dispute"); return d && takeBack(d.id, d.payment_id, d.amount_deducted); }
    default: if (String(body?.event).startsWith("payout.") && e("payout")) await payoutNews(e("payout"));
  }
}

// ---------- Sponsored places ----------
export async function promote(brandId: string, offerId: string, days: number) {
  const amount = days * config.PROMO_DAY_PAISE;
  await tx(async (c) => {
    await c.query("select pg_advisory_xact_lock(727276)"); // places are few, so sell them one at a time
    const [o] = await q(c, "select 1 from offers o join brands b on b.id = o.brand_id where o.id = $1 and b.id = $2 and o.status = 'live' and b.status = 'approved'", [offerId, brandId]);
    if (!o) throw notFound("Pick one of your live offers.");
    const taken = await q(c, "select offer_id, ends_at from promotions where ends_at > now() order by ends_at");
    if (taken.some((t) => t.offer_id === offerId)) throw conflict("already", "This offer is already sponsored.");
    if (taken.length >= config.PROMO_PLACES) throw conflict("full", config.PROMO_PLACES ? `All places are taken. The next one opens on ${taken[0].ends_at.toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" })}.` : "Sponsored places aren’t on sale.");
    await c.query("select 1 from accounts where kind = 'brand_funds' and owner_id = $1 for update", [brandId]);
    if ((await balance(c, "brand_funds", brandId)) < amount) throw bad("insufficient", "You don’t have enough funds. Add money first.");
    const [p] = await q(c, "insert into promotions (offer_id, days, amount_paise, ends_at) values ($1,$2,$3, now() + make_interval(days => $2)) returning id", [offerId, days, amount]);
    await post(c, `promo:${p.id}`, [{ kind: "brand_funds", owner: brandId, amount: -amount }, { kind: "platform_revenue", amount }]);
  });
  clearFeedCache();
}
