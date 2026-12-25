import { z } from "zod";
const list = z.string().default("").transform((s) => s.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean));
const Env = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().default("postgres://postgres@localhost:5432/pehla"),
  APP_KEY: z.string().optional(),
  WEB_ORIGIN: z.string().default("http://localhost:3000"),
  PUBLIC_API_URL: z.string().url().optional(), SUPPORT_EMAIL: z.string().default("hello@example.com"),
  MEMBER_DOMAINS: list, ADMIN_EMAILS: list,
  SMTP_URL: z.string().optional(), MAIL_FROM: z.string().default("Pehla <hello@example.com>"),
  TRUST_PROXY_HOPS: z.coerce.number().default(1),
  VAPID_PUBLIC_KEY: z.string().optional(), VAPID_PRIVATE_KEY: z.string().optional(),
  WEB_PUSH_CONTACT: z.string().default("mailto:hello@example.com"),
  WHATSAPP_TOKEN: z.string().optional(), WHATSAPP_PHONE_ID: z.string().optional(), WHATSAPP_ACCOUNT_ID: z.string().optional(),
  WHATSAPP_APP_SECRET: z.string().optional(), WHATSAPP_VERIFY_TOKEN: z.string().optional(), WHATSAPP_VERSION: z.string().default("v26.0"),
  EXPO_ACCESS_TOKEN: z.string().optional(),
  INTERNAL_KEY: z.string().min(16).optional(),
  REDIS_URL: z.string().optional(),
});
const env = Env.parse(process.env);
export const isProd = env.NODE_ENV === "production";
if (isProd && (!env.APP_KEY || !env.SMTP_URL)) throw new Error("APP_KEY and SMTP_URL are required in production");
if (env.WHATSAPP_TOKEN && !(env.WHATSAPP_PHONE_ID && env.WHATSAPP_APP_SECRET && env.WHATSAPP_VERIFY_TOKEN)) throw new Error("WhatsApp needs WHATSAPP_PHONE_ID, WHATSAPP_APP_SECRET and WHATSAPP_VERIFY_TOKEN too");
const key = Buffer.from(env.APP_KEY || Buffer.alloc(32, "dev-only-key").toString("base64"), "base64");
if (key.length !== 32) throw new Error("APP_KEY must be 32 bytes, base64 encoded");
export const config = { ...env, key, platformBps: 200, minPayoutPaise: 100_00, attributionDays: 30 };
