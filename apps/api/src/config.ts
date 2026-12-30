import { z } from "zod";
const list = z.string().default("").transform((s) => s.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean));
const list0 = z.string().default("").transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean));
const Env = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().default("postgres://postgres@localhost:5432/cashvapas"),
  APP_KEY: z.string().optional(),
  WEB_ORIGIN: z.string().default("http://localhost:3000"),
  ADMIN_ORIGIN: z.string().default("http://localhost:3001"),
  MEMBER_DOMAINS: list, ADMIN_EMAILS: list,
  // Local only: signs the shop in as this person, and the admin app in as the first of ADMIN_EMAILS.
  AUTO_LOGIN: z.string().trim().toLowerCase().pipe(z.email()).optional(),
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
  PLATFORM_FEE_BPS: z.coerce.number().int().min(0).max(2000).default(200),
  PROMO_DAY_PAISE: z.coerce.number().int().min(100).default(300_00), PROMO_PLACES: z.coerce.number().int().min(0).max(4).default(2),
  REVIEW_FROM_PAISE: z.coerce.number().int().default(5_000_00),
  TELEGRAM_BOT_TOKEN: z.string().regex(/^\d+:[\w-]{30,}$/, "TELEGRAM_BOT_TOKEN should look like 123456:ABC..., as @BotFather gave it").optional(), TELEGRAM_URL: z.string().default("https://api.telegram.org"),
  ALERT_WEBHOOK: z.url().optional(),
  INTERNAL_KEY: z.string().min(16).optional(),
  REDIS_URL: z.string().optional(),
});
// An empty line in a settings file means "not set".
const env = Env.parse(Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== "")));
export const isProd = env.NODE_ENV === "production";
if (isProd && (!env.APP_KEY || !env.SMTP_URL)) throw new Error("APP_KEY and SMTP_URL are required in production");
// Passkeys belong to the main site's name, so the admin site has to be that name or one under it.
const host = (s: string) => new URL(s).hostname;
if (host(env.ADMIN_ORIGIN) !== host(env.WEB_ORIGIN) && !host(env.ADMIN_ORIGIN).endsWith(`.${host(env.WEB_ORIGIN)}`)) throw new Error("ADMIN_ORIGIN must be a subdomain of WEB_ORIGIN, such as https://admin.example.com");
// Anyone who opens the site gets an account, and the admin app gives them the team's. It must never leave this computer.
if (env.AUTO_LOGIN && (isProd || host(env.WEB_ORIGIN) !== "localhost" || host(env.ADMIN_ORIGIN) !== "localhost")) throw new Error("AUTO_LOGIN only works in development, on localhost. Remove it.");
if (env.WHATSAPP_TOKEN && !(env.WHATSAPP_PHONE_ID && env.WHATSAPP_APP_SECRET && env.WHATSAPP_VERIFY_TOKEN)) throw new Error("WhatsApp needs WHATSAPP_PHONE_ID, WHATSAPP_APP_SECRET and WHATSAPP_VERIFY_TOKEN too");
if (env.RAZORPAY_KEY_ID && !(env.RAZORPAY_KEY_SECRET && env.RAZORPAY_WEBHOOK_SECRET.length)) throw new Error("Razorpay needs RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET too");
if (env.RAZORPAYX_ACCOUNT && !env.RAZORPAY_KEY_ID) throw new Error("RAZORPAYX_ACCOUNT needs RAZORPAY_KEY_ID too");
if (isProd && env.RAZORPAY_URL !== "https://api.razorpay.com") throw new Error("RAZORPAY_URL is only for tests");
if (isProd && env.TELEGRAM_URL !== "https://api.telegram.org") throw new Error("TELEGRAM_URL is only for tests");
if (isProd && env.RAZORPAY_KEY_ID?.startsWith("rzp_test_") && env.WEB_ORIGIN !== "http://localhost:3000") console.warn("Razorpay is in test mode: top-ups and withdrawals are not real money");
const key = Buffer.from(env.APP_KEY || Buffer.alloc(32, "dev-only-key").toString("base64"), "base64");
if (key.length !== 32) throw new Error("APP_KEY must be 32 bytes, base64 encoded");
export const config = { ...env, key, platformBps: env.PLATFORM_FEE_BPS, minPayoutPaise: 100_00, attributionDays: 30 };
