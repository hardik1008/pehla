import { readFile } from "node:fs/promises";
import { appEnv, config, isLive } from "./config";
import { token } from "./crypto";
import { pool, q, tx } from "./db";
import { claimDrop } from "./drops";
import { deliverInApp } from "./events";
import { post } from "./ledger";
import { migrate } from "./migrate";
import { confirmDue, createClick, fundBrand, recordOrder, requestPayout } from "./rewards";
import { decideMissing, escalateMissing, reportMissing } from "./missing";
import { savePhoto } from "./routes/connect";
import { refreshScores } from "./worker";
// The database refuses it too: migrate() stops at another environment's label, and production rejects anything marked as a sample.
if (isLive) throw new Error("The seed is sample data. It never runs in production.");
await migrate();
if ((await q(pool, "select 1 from brands limit 1")).length) { console.log(`already seeded (${appEnv})`); process.exit(0); }

// Fictional startups, for development only.
const B: [string, string, string, string, number, number, number, number, string, number][] = [
  // name, category, tagline, story, palette, public%, member%, share%, offer, typical order ₹
  ["Tapri Labs", "food", "Cold brew chai in a can", "We got tired of choosing between good chai and cold chai. Tapri Labs brews Assam leaf overnight, cans it with real ginger, and ships six at a time.", 0, 12, 20, 5, "Cashback on every six-pack", 540],
  ["Second Row", "fashion", "Oversized tees cut from surplus cotton", "Every shirt starts as mill surplus that would have been burned or dumped. We cut in small runs, so sizes sell out and don't come back.", 3, 10, 15, 5, "Cashback on all tees", 1199],
  ["Kavach Skin", "beauty", "Sunscreen that survives a Delhi summer", "No white cast, no sting, and it stays on through a metro ride. Tested on 200 students before we sold a single bottle.", 2, 15, 25, 6, "Launch cashback on SPF 50", 649],
  ["Humm Audio", "tech", "Repairable wireless headphones", "Four screws, a battery you can swap, and parts we promise to stock for five years.", 1, 6, 9, 3, "Cashback on Humm One", 4499],
  ["Parchi", "learning", "Handwritten notes, searchable", "Scan your notebook and find any line in it later. Built during exam week, for exam week.", 4, 25, 40, 10, "Cashback on the yearly plan", 999],
  ["Balcony Farm", "home", "Herbs that forgive you", "Self-watering planters with seeds chosen for Indian balconies, including the ones that get no sun.", 5, 14, 18, 5, "Cashback on starter kits", 849],
  ["Baithak", "events", "Tiny gigs in living rooms", "Thirty seats, one artist, no phones. New shows every Friday.", 0, 10, 20, 8, "Cashback on tickets", 799],
  ["Dand", "fitness", "Home strength kits, no gym needed", "Three resistance bands, one door anchor and a twelve-week plan inspired by the akhara.", 3, 12, 16, 5, "Cashback on the full kit", 1599],
];
const mk = async (email: string, name: string, member: boolean, role = "user") =>
  (await q(pool, "insert into users (email, name, is_member, role, ref_code, created_at, sample) values ($1,$2,$3,$4,$5, now() - interval '60 days', true) returning id", [email, name, member, role, token(6)]))[0].id as string;
const campus = async (slug: string, name: string, city: string, domain: string) => { const id = (await q(pool, "insert into campuses (slug, name, city, sample) values ($1,$2,$3,true) returning id", [slug, name, city]))[0].id as string; await pool.query("insert into campus_domains values ($1,$2)", [domain, id]); return id; };
const north = await campus("sample-north", "Sample Campus North", "Delhi", "campus.example"), west = await campus("sample-west", "Sample Campus West", "Pune", "west.example");
const admin = await mk("admin@campus.example", "Admin", true, "admin");
const buyers: { id: string; isMember: boolean }[] = [];
for (let i = 0; i < 260; i++) buyers.push({ id: await mk(i ? `buyer${i}@mail.example` : "student@campus.example", i ? `Buyer ${i}` : "Student", i === 0), isMember: i === 0 });

let n = 0;
for (const [name, category, tagline, story, palette, pub, mem, shr, title, price] of B) {
  const slug = name.toLowerCase().replace(/\W+/g, "-");
  const owner = await mk(n ? `founder${n}@campus.example` : "founder@campus.example", `${name} founder`, true);
  const [b] = await q(pool, `insert into brands (owner_id, slug, name, tagline, story, category, palette, website_url, status, sample) values ($1,$2,$3,$4,$5,$6,$7,$8,'approved',true) returning id`,
    [owner, slug, name, tagline, story, category, palette, `${config.WEB_ORIGIN}/demo-store?shop=${slug}`]);
  await q(pool, "insert into connections (brand_id, method, status, certified_at, checks) values ($1,'api','live', now(), $2)", [b.id, JSON.stringify({ link: { ok: true, note: "Found our tracking code on your page." }, order: { ok: true }, repeat: { ok: true }, return: { ok: true } })]);
  await savePhoto(b.id, await readFile(new URL(`../seed-photos/${slug}.jpg`, import.meta.url)));
  await fundBrand(b.id, 3_00_000_00, `SAMPLE-${slug}`, admin);
  const [o] = await q(pool, `insert into offers (brand_id, title, details, landing_url, public_bps, member_bps, sharer_bps, platform_bps, order_cap_paise, hold_days, budget_paise, status)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'live') returning id`, [b.id, title, "Works on new orders placed in the same browser within 30 days of your click. Delivery charges don't earn cashback.",
    `${config.WEB_ORIGIN}/demo-store?shop=${slug}&price=${price}`, pub * 100, mem * 100, shr * 100, config.platformBps, 5_000_00, n % 2 ? 7 : 14, 2_50_000_00]);
  for (let i = 0; i < 480 - n * 45; i++) {
    const buyer = buyers[i % 90 === 0 && n < 5 ? 0 : 1 + ((i * 17 + n * 5 + Math.floor(i / 9)) % 259)]!;
    const click = new URL((await createClick(o.id, buyer)).url).searchParams.get("cashvapas_click")!;
    // More visits lately than months ago, the way a growing shop looks.
    const ago = Math.floor(150 * (1 - Math.sqrt(((i * 0.618034 + n * 0.13) % 1 + 1) % 1)));
    if (i % 5 === 0) {
      const v = await recordOrder(b.id, { clickId: click, orderId: `S-${1000 + i}`, amountPaise: price * 100 * (1 + (i % 3 === 0 ? 1 : 0)) });
      await pool.query("update conversions set created_at = now() - make_interval(days => $2), confirm_at = now() - make_interval(days => $2) + make_interval(days => $3) where id = $1", [v.id, ago, n % 2 ? 7 : 14]);
    }
    await pool.query("update clicks set created_at = now() - make_interval(days => $2, hours => $3) where id = $1", [click, ago, i % 9]);
  }
  n++;
}
const drop = async (slug: string, bps: number, slots: number, startsIn: number, hours: number) => (await q(pool, `insert into drops (offer_id, user_bps, slots, starts_at, ends_at, status)
  select o.id, $2, $3, now() + make_interval(mins => $4), now() + make_interval(mins => $4, hours => $5), 'approved' from offers o join brands b on b.id = o.brand_id where b.slug = $1 returning id`, [slug, bps, slots, startsIn, hours]))[0].id as string;
const live = await drop("baithak", 5000, 20, 0, 48);
for (const b of buyers.slice(40, 48)) await claimDrop(live, b);
await drop("tapri-labs", 4500, 50, 26 * 60, 3);
// Customer numbers follow the made-up order dates, and a few people say what they thought.
await pool.query("alter table customers drop constraint customers_number_check");
await pool.query("update customers set number = -number");
await pool.query("update customers c set number = x.n, created_at = x.first from (select brand_id, user_id, row_number() over (partition by brand_id order by min(created_at), user_id) n, min(created_at) as first from conversions group by 1, 2) x where x.brand_id = c.brand_id and x.user_id = c.user_id");
await pool.query("alter table customers add constraint customers_number_check check (number > 0)");
const SAID: Record<string, [number, string][]> = {
  "tapri-labs": [[5, "Tastes like the real thing, just cold. The ginger one goes first in our hostel."], [4, "Good, slightly sweet for me. Arrived in two days."], [5, "Third order. That says enough."]],
  "second-row": [[5, "Heavy cotton, holds its shape after washing."], [4, "Runs large, so go one size down."], [5, "Nobody else on campus has this blue."]],
  "kavach-skin": [[5, "No white cast on my skin, finally."], [5, "Survived a full day of cricket."], [3, "Works well but the tube is small."]],
  "humm-audio": [[5, "Swapped the battery myself in five minutes."], [4, "Sound is great, a little tight at first."], [5, "Dropped them, ordered one part, fixed."]],
};
for (const [slug, list] of Object.entries(SAID)) {
  const [b] = await q(pool, "select id from brands where slug = $1", [slug]);
  const who = await q(pool, "select user_id from customers where brand_id = $1 order by number limit 3", [b.id]);
  for (const [i, w] of who.entries()) {
    await pool.query("insert into reviews (brand_id, user_id, rating, body, created_at) values ($1,$2,$3,$4, now() - make_interval(days => $5))", [b.id, w.user_id, list[i]![0], list[i]![1], 2 + i * 5]);
    await pool.query("update brands set rating_sum = rating_sum + $2, rating_count = rating_count + 1 where id = $1", [b.id, list[i]![0]]);
  }
}
await pool.query("update reviews set reply = 'Next batch comes in a bigger tube. Thank you for telling us.' where body like 'Works well but%'");
await pool.query("update brands set show_traction = true where slug in ('tapri-labs','humm-audio')");
// Something for the team to do in the admin app.
const maker = await mk("founder8@campus.example", "Nukkad Press founder", true);
await q(pool, "insert into brands (owner_id, slug, name, tagline, story, category, palette, website_url, status, sample) values ($1,'nukkad-press','Nukkad Press','Pocket zines from street-corner writers','','learning',5,$2,'review',true)", [maker, `${config.WEB_ORIGIN}/demo-store?shop=nukkad-press`]);
const [visits] = [await q(pool, `select distinct on (k.brand_id) k.id, k.user_id from clicks k join brands b on b.id = k.brand_id where b.slug in ('second-row','tapri-labs') and k.user_id <> $1 and k.created_at > now() - interval '20 days' and not exists (select 1 from conversions v where v.click_id = k.id) order by k.brand_id, k.created_at desc`, [buyers[0]!.id])];
for (const [i, k] of visits.entries()) {
  const m = await reportMissing(k.user_id, { clickId: k.id, orderRef: `TL-20${i + 41}`, amountPaise: 1_080_00 });
  if (i) { await decideMissing(m.id, false, "We can’t find this order number.", { ownerOf: (await q(pool, "select brand_id b from missing_orders where id = $1", [m.id]))[0].b }); await escalateMissing(k.user_id, m.id); }
}
await pool.query("update users set campus_id = $1 where is_member", [north]);
await pool.query("update users set campus_id = $1 where email like 'buyer%5@%'", [west]);
await pool.query("update brands set campus_id = case when slug in ('second-row','parchi','dand') then $2::uuid else $1::uuid end", [north, west]);
await pool.query("insert into promotions (offer_id, days, amount_paise, ends_at) select o.id, 7, 210000, now() + interval '7 days' from offers o join brands b on b.id = o.brand_id where b.slug = 'balcony-farm'");
await tx(async (c) => { const [p] = await q(c, "select p.id, p.amount_paise a, o.brand_id b from promotions p join offers o on o.id = p.offer_id"); await post(c, `promo:${p.id}`, [{ kind: "brand_funds", owner: p.b, amount: -p.a }, { kind: "platform_revenue", amount: p.a }]); });
while (await confirmDue()) { /* release everything past its return window */ }
const [rich] = await q(pool, "select owner_id id from accounts where kind = 'user_available' and owner_id <> $1 and balance_paise >= 30000 order by balance_paise desc limit 1", [buyers[0]!.id]);
if (rich) await requestPayout(rich.id, "sample-payout", 25_000, "buyer@bank");
await refreshScores();
while (await deliverInApp());
await pool.query("update deliveries set status = 'done'"); // sample people have no inbox
console.log(appEnv === "staging" ? "Seeded. Sample people have no inbox, so sign in with your own address." : "Seeded. Sign in as student@campus.example, founder@campus.example or admin@campus.example.");
await pool.end();
