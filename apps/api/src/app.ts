import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import Fastify from "fastify";
import { Redis } from "ioredis";
import { ZodError } from "zod";
import { checkOrigin } from "./auth";
import { config, isLive } from "./config";
import { pool } from "./db";
import { HttpError } from "./errors";
import { accountRoutes } from "./routes/account";
import { adminRoutes } from "./routes/admin";
import { communityRoutes } from "./routes/community";
import { connectRoutes } from "./routes/connect";
import { brandApiRoutes } from "./routes/brand-api";
import { dealRoutes } from "./routes/deals";
import { placeOrderRoutes } from "./routes/place-orders";
import { orderSearchRoutes } from "./routes/order-search";
import { productRoutes } from "./routes/products";
import { profileRoutes } from "./routes/profile";
import { supportRoutes } from "./routes/support";
import { publicRoutes } from "./routes/public";
import { raise } from "./ops";
import { growthRoutes } from "./routes/growth";
import { razorpayRoutes } from "./routes/razorpay";
import { teamRoutes } from "./routes/team";
import { studioRoutes } from "./routes/studio";
import { userRoutes } from "./routes/user";
import { whatsappRoutes } from "./routes/whatsapp";

// The database is overloaded, restarting or out of reach. Orders and withdrawals carry their own id, so sending one again is safe.
const BUSY = new Set(["40P01", "40001", "57014", "55P03", "53300", "57P01", "57P02", "57P03", "ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "EAI_AGAIN", "ETIMEDOUT", "EHOSTUNREACH"]);
/** What a request looks like in the log. A seller's code is a secret, and searches can hold someone's email, so neither is written down. */
export const logged = (url: string) => url.split("?")[0]!.replace(/(\/v1\/bills\/)[^/]+/, "$1…");
export async function buildApp() {
  const app = Fastify({
    trustProxy: (_ip: string, hop: number) => hop < config.TRUST_PROXY_HOPS, bodyLimit: 64 * 1024,
    logger: config.NODE_ENV === "test" ? { level: "error" } : { redact: ["req.headers.authorization", "req.headers.cookie"], serializers: { req: (r) => ({ method: r.method, url: logged(r.url), host: r.host, remoteAddress: r.ip }) } },
  });
  const redis = config.REDIS_URL ? new Redis(config.REDIS_URL, { maxRetriesPerRequest: 1 }) : undefined;
  redis?.on("error", (e) => app.log.error(e, "redis"));
  app.addHook("onClose", async () => { redis?.disconnect(); });
  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, { origin: [config.WEB_ORIGIN, config.BUSINESS_ORIGIN, config.ADMIN_ORIGIN], credentials: true });
  await app.register(cookie);
  await app.register(rateLimit, { global: false, redis, skipOnError: true });
  // A whole campus can share one address, so the per-address limit only stops floods. Fair use is limited per person on each route.
  // It is counted apart from those, so a made-up sign-in token can't get around both.
  const flood = app.createRateLimit({ max: 3000, timeWindow: "1 minute", keyGenerator: (r) => `ip:${r.ip}` });
  app.addHook("onRequest", async (req) => {
    if (req.routeOptions.config?.rateLimit === false) return;
    // The web server renders pages for everyone from one address, so it identifies itself instead of sharing one limit.
    if (config.INTERNAL_KEY && req.method === "GET" && req.headers["x-internal-key"] === config.INTERNAL_KEY) return;
    const l = await flood(req).catch(() => null);
    if (l && !l.isAllowed && l.isExceeded) throw new HttpError(429, "slow_down", "Too many tries. Wait a minute and try again.");
  });
  app.addHook("preHandler", async (req) => checkOrigin(req));
  app.setErrorHandler((e: any, req, reply) => {
    if (e instanceof ZodError) {
      const i = e.issues[0]!;
      return reply.code(400).send({ code: "invalid", field: i.path.join("."), message: i.message });
    }
    if (e instanceof HttpError) return reply.code(e.statusCode).send({ code: e.code, message: e.message });
    if (e.statusCode === 429) return reply.code(429).send({ code: "slow_down", message: "Too many tries. Wait a minute and try again." });
    if (e.statusCode >= 400 && e.statusCode < 500) return reply.code(e.statusCode).send({ code: "bad_request", message: e.message });
    if (e.code === "22021" || e.code === "22P05") return reply.code(400).send({ code: "invalid", message: "That has a character we can’t save. Remove it and try again." });
    req.log.error(e);
    if (BUSY.has(e.code) || /timeout exceeded when trying to connect|Connection terminated/.test(e.message)) return reply.code(503).header("retry-after", "2").send({ code: "busy", message: "We’re very busy right now. Try again in a moment." });
    raise(`error:${req.method} ${req.routeOptions.url}`, "Requests are failing", `${req.method} ${req.routeOptions.url}: ${e.code ?? e.name}`);
    return reply.code(500).send({ code: "server", message: "Something went wrong on our side. Try again in a moment." });
  });
  app.get("/healthz", { config: { rateLimit: false } }, async () => ({ ok: true }));
  app.get("/readyz", { config: { rateLimit: false } }, async () => { await pool.query("select 1"); return { ok: true }; });
  await app.register(publicRoutes);
  await app.register(accountRoutes);
  await app.register(userRoutes);
  await app.register(whatsappRoutes);
  await app.register(razorpayRoutes);
  await app.register(growthRoutes);
  await app.register(studioRoutes);
  await app.register(teamRoutes);
  await app.register(placeOrderRoutes);
  await app.register(productRoutes);
  await app.register(profileRoutes);
  await app.register(supportRoutes);
  await app.register(orderSearchRoutes);
  await app.register(connectRoutes);
  await app.register(communityRoutes);
  await app.register(dealRoutes);
  await app.register(adminRoutes);
  await app.register(brandApiRoutes);
  if (!isLive) await app.register((await import("./routes/dev")).devRoutes);
  return app;
}
