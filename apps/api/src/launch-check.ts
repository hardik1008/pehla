import { createTransport } from "nodemailer";
import { appEnv, config } from "./config";
import { pool, q } from "./db";
import { labelOf, sampleCounts } from "./environment";
import { payoutsOn, razorpay, topupsOn } from "./razorpay";
import { whatsappReady } from "./whatsapp";
/** What still stands between this server and a public launch. Changes nothing. */
const yes = async (f: () => Promise<unknown>) => { try { return !!(await f()); } catch { return false; } }, some = (sql: string, args: unknown[] = []) => yes(async () => (await q(pool, sql, args)).length);
const live = !!config.RAZORPAY_KEY_ID?.startsWith("rzp_live_");
const site = (path: string) => fetch(`${config.WEB_ORIGIN}${path}`, { signal: AbortSignal.timeout(8000) }).then((r) => r.text());
const LIST: [need: "start" | "launch" | "nice", what: string, ok: boolean, fix: string][] = [
  ["launch", "This is the production server and database", await yes(async () => appEnv === "production" && (await labelOf(pool)) === "production"), appEnv === "production" ? "Run ./deploy/start.sh, which labels the database." : `This is ${appEnv}. Production needs a server and an empty database of its own.`],
  ["launch", "No sample people or startups", await yes(async () => { const n = await sampleCounts(pool); return n.people + n.startups + n.campuses === 0; }), "Look with: docker compose run --rm migrate node dist/sample-data-run.js"],
  ["start", "Addresses use https", [config.WEB_ORIGIN, config.ADMIN_ORIGIN, config.BUSINESS_ORIGIN].every((o) => o.startsWith("https:")), "Set DOMAIN."],
  ["start", "The site opens", await yes(async () => (await site("/")).includes("Cashvapas")), "Point the domain’s DNS at this server and open ports 80 and 443."],
  ["start", "The business app opens", await yes(async () => (await fetch(config.BUSINESS_ORIGIN, { signal: AbortSignal.timeout(8000) })).ok), "Point business.<your domain> at this server too."],
  ["start", "Email can be sent", await yes(() => createTransport(config.SMTP_URL!, { connectionTimeout: 8000 } as object).verify()), "Check SMTP_URL."],
  ["start", "An admin with a passkey", await some("select 1 from users u join passkeys p on p.user_id = u.id where u.email = any($1) limit 1", [config.ADMIN_EMAILS]), "Sign in to the admin app with an address from ADMIN_EMAILS and add a passkey."],
  ["start", "A backup from the last day", await some("select 1 from heartbeats where name = 'backup' and at > now() - interval '26 hours'"), "Look at: docker compose logs backup"],
  ["launch", "Encrypted backups in another place", await some("select 1 from heartbeats where name = 'offsite' and at > now() - interval '26 hours'"), "Fill in deploy/offsite.env. See docs/DEPLOY.md."],
  ["launch", "A backup was restored and its books balanced", await some("select 1 from heartbeats where name = 'restore' and at > now() - interval '35 days'"), "It happens by itself within minutes of the first backup. Look at: docker compose logs backup"],
  ["launch", "The app can’t rewrite its own books", await yes(async () => !(await q(pool, "select has_table_privilege('entries', 'update') p"))[0].p), "Run ./deploy/start.sh, which gives the app its own database sign-in."],
  ["launch", "Founders can pay online", live && topupsOn && (await yes(() => razorpay("GET", "/payments?count=1"))), topupsOn && !live ? "These are test keys. Swap in the live ones." : "Add the Razorpay live keys."],
  ["launch", "Withdrawals send themselves", live && payoutsOn, "Open a RazorpayX current account, add this server’s address to its allowed list, and set RAZORPAYX_ACCOUNT."],
  ["launch", "Razorpay’s messages arrive", await some("select 1 from topups where status = 'paid' union select 1 from payouts where settled_by = 'provider' limit 1"), "Make one small top-up and one withdrawal after setting up the webhook."],
  ["launch", "Company and grievance contact are shown", await yes(async () => (await site("/privacy")).includes("Grievance officer")), "Set COMPANY_NAME, COMPANY_ADDRESS, GRIEVANCE_NAME and GRIEVANCE_EMAIL."],
  ["launch", "A lawyer approved the terms", await yes(async () => { const t = await site("/terms"); return t.includes("Terms") && !t.includes("This is a draft"); }), "Set LEGAL_REVIEWED=yes only after they have."],
  ["launch", "At least one campus", await some("select 1 from campuses limit 1"), "Add it in the admin app."],
  ["launch", "A real store with a tracked order", await some("select 1 from conversions v join connections x on x.brand_id = v.brand_id where v.source <> 'missing' limit 1"), "Connect one startup and buy something through Cashvapas."],
  ["nice", "Phone sign-in by WhatsApp", whatsappReady, "See docs/WHATSAPP.md."],
  ["nice", "Browser notifications", !!config.VAPID_PUBLIC_KEY, "See docs/PUSH.md."],
  ["nice", "Something outside watches the site", !!config.HEARTBEAT_URL, "Set HEARTBEAT_URL."],
  ["nice", "Alerts go to a chat too", !!config.ALERT_WEBHOOK, "Set ALERT_WEBHOOK."],
];
const NAMES = { start: "To let anyone in", launch: "Before strangers and real money", nice: "Worth having" };
for (const need of ["start", "launch", "nice"] as const) { console.log(`\n${NAMES[need]}`); for (const [n, what, ok, fix] of LIST) if (n === need) console.log(ok ? `  ✓ ${what}` : `  ✗ ${what}\n      ${fix}`); }
const left = LIST.filter(([n, , ok]) => n !== "nice" && !ok).length;
console.log(left ? `\n${left} left before a public launch. An independent security test isn’t something this can check.\n` : "\nReady. Have you had an independent security test?\n");
await pool.end(); process.exit(left ? 1 : 0);
