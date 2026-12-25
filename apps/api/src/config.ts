import { z } from "zod";
const list = z.string().default("").transform((s) => s.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean));
const Env = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().default("postgres://postgres@localhost:5432/pehla"),
  APP_KEY: z.string().optional(),
  WEB_ORIGIN: z.string().default("http://localhost:3000"),
  MEMBER_DOMAINS: list, ADMIN_EMAILS: list,
  SMTP_URL: z.string().optional(), MAIL_FROM: z.string().default("Pehla <hello@example.com>"),
  TRUST_PROXY_HOPS: z.coerce.number().default(1),
  INTERNAL_KEY: z.string().min(16).optional(),
  REDIS_URL: z.string().optional(),
});
const env = Env.parse(process.env);
export const isProd = env.NODE_ENV === "production";
if (isProd && (!env.APP_KEY || !env.SMTP_URL)) throw new Error("APP_KEY and SMTP_URL are required in production");
const key = Buffer.from(env.APP_KEY || Buffer.alloc(32, "dev-only-key").toString("base64"), "base64");
if (key.length !== 32) throw new Error("APP_KEY must be 32 bytes, base64 encoded");
export const config = { ...env, key, platformBps: 200, minPayoutPaise: 100_00, attributionDays: 30 };
