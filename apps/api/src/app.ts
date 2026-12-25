import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import Fastify from "fastify";
import { Redis } from "ioredis";
import { ZodError } from "zod";
import { checkOrigin } from "./auth";
import { config, isProd } from "./config";
import { pool } from "./db";
import { HttpError } from "./errors";
import { accountRoutes } from "./routes/account";
import { adminRoutes } from "./routes/admin";
import { communityRoutes } from "./routes/community";
import { connectRoutes } from "./routes/connect";
import { brandApiRoutes } from "./routes/brand-api";
import { publicRoutes } from "./routes/public";
import { studioRoutes } from "./routes/studio";
import { userRoutes } from "./routes/user";
import { whatsappRoutes } from "./routes/whatsapp";

export async function buildApp() {
  const app = Fastify({
    trustProxy: (_ip: string, hop: number) => hop < config.TRUST_PROXY_HOPS, bodyLimit: 64 * 1024,
    logger: config.NODE_ENV === "test" ? false : { redact: ["req.headers.authorization", "req.headers.cookie"] },
  });
  const redis = config.REDIS_URL ? new Redis(config.REDIS_URL, { maxRetriesPerRequest: 1 }) : undefined;
  redis?.on("error", (e) => app.log.error(e, "redis"));
  app.addHook("onClose", async () => { redis?.disconnect(); });
  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, { origin: [config.WEB_ORIGIN, config.ADMIN_ORIGIN], credentials: true });
  await app.register(cookie);
  // A whole campus can share one address, so the per-address limit only stops floods. Fair use is limited per person on each route.
  await app.register(rateLimit, { max: 3000, timeWindow: "1 minute", redis, skipOnError: true,
    // The web server renders pages for everyone from one address, so it identifies itself instead of sharing one limit.
    allowList: (req) => !!config.INTERNAL_KEY && req.method === "GET" && req.headers["x-internal-key"] === config.INTERNAL_KEY });
  app.addHook("preHandler", async (req) => checkOrigin(req));
  app.setErrorHandler((e: any, req, reply) => {
    if (e instanceof ZodError) {
      const i = e.issues[0]!;
      return reply.code(400).send({ code: "invalid", field: i.path.join("."), message: i.message });
    }
    if (e instanceof HttpError) return reply.code(e.statusCode).send({ code: e.code, message: e.message });
    if (e.statusCode === 429) return reply.code(429).send({ code: "slow_down", message: "Too many tries. Wait a minute and try again." });
    if (e.statusCode >= 400 && e.statusCode < 500) return reply.code(e.statusCode).send({ code: "bad_request", message: e.message });
    req.log.error(e);
    return reply.code(500).send({ code: "server", message: "Something went wrong on our side. Try again in a moment." });
  });
  app.get("/healthz", { config: { rateLimit: false } }, async () => ({ ok: true }));
  app.get("/readyz", { config: { rateLimit: false } }, async () => { await pool.query("select 1"); return { ok: true }; });
  await app.register(publicRoutes);
  await app.register(accountRoutes);
  await app.register(userRoutes);
  await app.register(whatsappRoutes);
  await app.register(studioRoutes);
  await app.register(connectRoutes);
  await app.register(communityRoutes);
  await app.register(adminRoutes);
  await app.register(brandApiRoutes);
  if (!isProd) await app.register((await import("./routes/dev")).devRoutes);
  return app;
}
