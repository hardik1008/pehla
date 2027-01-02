import { z } from "zod";
const list = z.string().default("").transform((s) => s.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean));
const list0 = z.string().default("").transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean));
const Env = z.object({
  // Never guessed: a real server that forgot this would show sign-in codes on screen.
  NODE_ENV: z.enum(["development", "test", "production"], "Set NODE_ENV to production on a server, or to development on your own computer."),
  // Whose data this is. NODE_ENV says how the code runs: staging is a built server too, but with pretend money.
  APP_ENV: z.enum(["development", "testing", "staging", "production"], "APP_ENV must be development, testing, staging or production.").optional(),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().optional(),
  APP_KEY: z.string().optional(),
  // Locks store secrets and gift card codes. Separate from APP_KEY, so either can change alone. OLD_SECRETS_KEYS still open what they locked.
  SECRETS_KEY: z.string().optional(), OLD_SECRETS_KEYS: list0,
  WEB_ORIGIN: z.string().default("http://localhost:3000"),
  ADMIN_ORIGIN: z.string().default("http://localhost:3001"),
  BUSINESS_ORIGIN: z.string().default("http://localhost:3002"),
  MEMBER_DOMAINS: list, ADMIN_EMAILS: list,
  // Local only: signs the shop in as the first person, the business app in as the second, and the admin app in as the first of ADMIN_EMAILS.
  AUTO_LOGIN: z.string().trim().toLowerCase().pipe(z.email()).optional(), AUTO_LOGIN_BUSINESS: z.string().trim().toLowerCase().pipe(z.email()).optional(),
  SMTP_URL: z.string().optional(), MAIL_FROM: z.string().default("Cashvapas <hello@example.com>"),
  TRUST_PROXY_HOPS: z.coerce.number().default(1),
  VAPID_PUBLIC_KEY: z.string().optional(), VAPID_PRIVATE_KEY: z.string().optional(),
  WEB_PUSH_CONTACT: z.string().default("mailto:hello@example.com"),
  WHATSAPP_TOKEN: z.string().optional(), WHATSAPP_PHONE_ID: z.string().optional(), WHATSAPP_ACCOUNT_ID: z.string().optional(),
  WHATSAPP_APP_SECRET: z.string().optional(), WHATSAPP_VERIFY_TOKEN: z.string().optional(), WHATSAPP_VERSION: z.string().default("v26.0"),
  EXPO_ACCESS_TOKEN: z.string().optional(),
  // Razorpay: the same key pair takes founders' top-ups and, with a RazorpayX account number, sends withdrawals.
  RAZORPAY_KEY_ID: z.string().optional(), RAZORPAY_KEY_SECRET: z.string().optional(), RAZORPAY_WEBHOOK_SECRET: list0,
  RAZORPAYX_ACCOUNT: z.string().optional(), RAZORPAY_URL: z.string().default("https://api.razorpay.com"),
  // A payment typed in by hand from this amount needs a second person. Online top-ups can be disputed for a while, so they can't leave before this many days.
  SECOND_PERSON_FROM_PAISE: z.coerce.number().int().min(1).default(10_000_00), TOPUP_HOLD_DAYS: z.coerce.number().int().min(0).max(120).default(3),
  // Pinged every minute while the jobs run, so an outside service notices when they stop.
  HEARTBEAT_URL: z.url().optional(),
  PLATFORM_FEE_BPS: z.coerce.number().int().min(0).max(2000).default(200),
  PROMO_DAY_PAISE: z.coerce.number().int().min(100).default(300_00), PROMO_PLACES: z.coerce.number().int().min(0).max(4).default(2),
  REVIEW_FROM_PAISE: z.coerce.number().int().default(5_000_00),
  ALERT_WEBHOOK: z.url().optional(),
  INTERNAL_KEY: z.string().min(16).optional(),
  REDIS_URL: z.string().optional(),
});
// An empty line in a settings file means "not set".
const env = Env.parse(Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== "")));
export const isProd = env.NODE_ENV === "production";
export type Environment = NonNullable<typeof env.APP_ENV>;
/** Left out, a server counts as production, which has the strictest rules. */
export const appEnv: Environment = env.APP_ENV ?? ({ development: "development", test: "testing", production: "production" } as const)[env.NODE_ENV];
/** Real people and real money. Sample data, test payments and the sample store never work here. */
export const isLive = appEnv === "production";
if ((appEnv === "staging" || isLive) && !isProd) throw new Error(`APP_ENV=${appEnv} needs NODE_ENV=production`);
if (isProd && appEnv === "development") throw new Error("A server can't be a development environment. Use APP_ENV=staging or production.");
if (isProd && !env.DATABASE_URL) throw new Error("DATABASE_URL is required on a server");
if (isLive && [...env.ADMIN_EMAILS, ...env.MEMBER_DOMAINS].some((x) => /[@.](example|test|invalid|localhost)$/.test(x))) throw new Error("ADMIN_EMAILS and MEMBER_DOMAINS still hold sample addresses. Use real ones in production.");
if (isProd && (!env.APP_KEY || !env.SMTP_URL)) throw new Error("APP_KEY and SMTP_URL are required in production");
// Passkeys belong to the main site's name, so the other apps have to be that name or one under it.
const host = (s: string) => new URL(s).hostname;
for (const k of ["ADMIN_ORIGIN", "BUSINESS_ORIGIN"] as const) if (host(env[k]) !== host(env.WEB_ORIGIN) && !host(env[k]).endsWith(`.${host(env.WEB_ORIGIN)}`)) throw new Error(`${k} must be a subdomain of WEB_ORIGIN, such as https://${k === "ADMIN_ORIGIN" ? "admin" : "business"}.example.com`);
// Each app is trusted for different actions, so two can't share an address.
if (new Set([env.WEB_ORIGIN, env.ADMIN_ORIGIN, env.BUSINESS_ORIGIN]).size < 3) throw new Error("WEB_ORIGIN, ADMIN_ORIGIN and BUSINESS_ORIGIN must be different");
// Anyone who opens the site gets an account, and the admin app gives them the team's. It must never leave this computer.
if ((env.AUTO_LOGIN || env.AUTO_LOGIN_BUSINESS) && (isProd || [env.WEB_ORIGIN, env.ADMIN_ORIGIN, env.BUSINESS_ORIGIN].some((o) => host(o) !== "localhost"))) throw new Error("AUTO_LOGIN only works in development, on localhost. Remove it.");
if (env.WHATSAPP_TOKEN && !(env.WHATSAPP_PHONE_ID && env.WHATSAPP_APP_SECRET && env.WHATSAPP_VERIFY_TOKEN)) throw new Error("WhatsApp needs WHATSAPP_PHONE_ID, WHATSAPP_APP_SECRET and WHATSAPP_VERIFY_TOKEN too");
if (env.RAZORPAY_KEY_ID && !(env.RAZORPAY_KEY_SECRET && env.RAZORPAY_WEBHOOK_SECRET.length)) throw new Error("Razorpay needs RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET too");
if (env.RAZORPAYX_ACCOUNT && !env.RAZORPAY_KEY_ID) throw new Error("RAZORPAYX_ACCOUNT needs RAZORPAY_KEY_ID too");
if (isProd && env.RAZORPAY_URL !== "https://api.razorpay.com") throw new Error("RAZORPAY_URL is only for tests");
if (isLive && env.RAZORPAY_KEY_ID?.startsWith("rzp_test_")) throw new Error("These are Razorpay test keys. Production needs the live ones. Try test keys with APP_ENV=staging.");
if (!isLive && env.RAZORPAY_KEY_ID?.startsWith("rzp_live_")) throw new Error(`These are live Razorpay keys, which move real money. ${appEnv} needs test keys.`);
const key32 = (s: string, name: string) => { const k = Buffer.from(s, "base64"); if (k.length !== 32) throw new Error(`${name} must be 32 bytes, base64 encoded`); return k; };
const key = Buffer.from(env.APP_KEY || Buffer.alloc(32, "dev-only-key").toString("base64"), "base64");
if (key.length !== 32) throw new Error("APP_KEY must be 32 bytes, base64 encoded");
const secretKeys = [...(env.SECRETS_KEY ? [key32(env.SECRETS_KEY, "SECRETS_KEY")] : []), key, ...env.OLD_SECRETS_KEYS.map((k) => key32(k, "OLD_SECRETS_KEYS"))];
export const config = { ...env, DATABASE_URL: env.DATABASE_URL ?? "postgres://postgres@localhost:5432/cashvapas", key, secretKeys, platformBps: env.PLATFORM_FEE_BPS, minPayoutPaise: 100_00, attributionDays: 30 };
