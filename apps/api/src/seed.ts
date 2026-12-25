import { isProd, config } from "./config";
import { token } from "./crypto";
import { pool, q } from "./db";
import { claimDrop } from "./drops";
import { deliverInApp } from "./events";
import { migrate } from "./migrate";
import { confirmDue, createClick, fundBrand, recordOrder } from "./rewards";
import { refreshScores } from "./worker";
if (isProd) throw new Error("The seed is sample data. It doesn't run in production.");
await migrate();
if ((await q(pool, "select 1 from brands limit 1")).length) { console.log("already seeded"); process.exit(0); }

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
  (await q(pool, "insert into users (email, name, is_member, role, ref_code) values ($1,$2,$3,$4,$5) returning id", [email, name, member, role, token(6)]))[0].id as string;
const admin = await mk("admin@campus.example", "Admin", true, "admin");
const buyers: { id: string; isMember: boolean }[] = [];
for (let i = 0; i < 12; i++) buyers.push({ id: await mk(i ? `buyer${i}@mail.example` : "student@campus.example", i ? `Buyer ${i}` : "Student", i === 0), isMember: i === 0 });

let n = 0;
for (const [name, category, tagline, story, palette, pub, mem, shr, title, price] of B) {
  const slug = name.toLowerCase().replace(/\W+/g, "-");
  const owner = await mk(n ? `founder${n}@campus.example` : "founder@campus.example", `${name} founder`, true);
  const [b] = await q(pool, `insert into brands (owner_id, slug, name, tagline, story, category, palette, website_url, status) values ($1,$2,$3,$4,$5,$6,$7,$8,'approved') returning id`,
    [owner, slug, name, tagline, story, category, palette, `${config.WEB_ORIGIN}/demo-store?shop=${slug}`]);
  await fundBrand(b.id, 40_000_00, `SAMPLE-${slug}`, admin);
  const [o] = await q(pool, `insert into offers (brand_id, title, details, landing_url, public_bps, member_bps, sharer_bps, platform_bps, order_cap_paise, hold_days, budget_paise, status)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'live') returning id`, [b.id, title, "Works on new orders placed in the same browser within 30 days of your click. Delivery charges don't earn cashback.",
    `${config.WEB_ORIGIN}/demo-store?shop=${slug}&price=${price}`, pub * 100, mem * 100, shr * 100, config.platformBps, 5_000_00, n % 2 ? 7 : 14, 25_000_00]);
  for (let i = 0; i < 60 - n * 5; i++) {
    const buyer = buyers[(i * 5 + n) % 12]!;
    const click = new URL(await createClick(o.id, buyer)).searchParams.get("pehla_click")!;
    const ago = (i * 7 + n * 3) % 29;
    await pool.query("update clicks set created_at = now() - make_interval(days => $2, hours => $3) where id = $1", [click, ago, i % 9]);
    if (i % 4 === 0) {
      const v = await recordOrder(b.id, { clickId: click, orderId: `S-${1000 + i}`, amountPaise: price * 100 * (1 + (i % 3 === 0 ? 1 : 0)) });
      await pool.query("update conversions set created_at = now() - make_interval(days => $2), confirm_at = now() - make_interval(days => $2) + make_interval(days => $3) where id = $1", [v.id, ago, n % 2 ? 7 : 14]);
    }
  }
  n++;
}
const drop = async (slug: string, bps: number, slots: number, startsIn: number, hours: number) => (await q(pool, `insert into drops (offer_id, user_bps, slots, starts_at, ends_at, status)
  select o.id, $2, $3, now() + make_interval(mins => $4), now() + make_interval(mins => $4, hours => $5), 'approved' from offers o join brands b on b.id = o.brand_id where b.slug = $1 returning id`, [slug, bps, slots, startsIn, hours]))[0].id as string;
const live = await drop("baithak", 5000, 20, 0, 48);
for (const b of buyers.slice(1, 9)) await claimDrop(live, b);
await drop("tapri-labs", 4500, 50, 26 * 60, 3);
while (await confirmDue()) { /* release everything past its return window */ }
await refreshScores();
while (await deliverInApp());
await pool.query("update deliveries set status = 'done'"); // sample people have no inbox
console.log("Seeded. Sign in as student@campus.example, founder@campus.example or admin@campus.example.");
await pool.end();
