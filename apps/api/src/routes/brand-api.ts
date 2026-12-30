import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { same, signBody, unseal } from "../crypto";
import { pool, q } from "../db";
import { HttpError } from "../errors";
import { ingest, receive } from "../connect/engine";

/** Server-to-server API that startups call when an order is placed or cancelled. See docs/INTEGRATION.md. */
export async function brandApiRoutes(app: FastifyInstance) {
  // The signature covers the exact bytes sent, so keep the raw body here.
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "string" }, (_r, body, done) => done(null, body));
  const denied = () => new HttpError(401, "bad_signature", "Check your brand id, secret and timestamp.");
  async function verify(req: FastifyRequest) {
    const id = req.headers["x-cashvapas-brand"], ts = req.headers["x-cashvapas-timestamp"], sig = req.headers["x-cashvapas-signature"];
    if (typeof id !== "string" || typeof ts !== "string" || typeof sig !== "string" || !z.uuid().safeParse(id).success) throw denied();
    if (!(Math.abs(Date.now() / 1000 - Number(ts)) <= 300)) throw denied();
    const [b] = await q(pool, "select id, secret_enc from brands where id = $1", [id]);
    if (!b?.secret_enc || !same(Buffer.from(signBody(unseal(b.secret_enc), ts, req.body as string)), Buffer.from(sig))) throw denied();
    let json: unknown;
    try { json = JSON.parse(req.body as string); } catch { throw new HttpError(400, "invalid", "The body isn't valid JSON."); }
    return { brandId: b.id as string, json };
  }
  const orderId = z.string().min(1).max(100);
  app.post("/v1/orders", async (req, reply) => {
    const { brandId, json } = await verify(req);
    const b = z.object({ clickId: z.uuid(), orderId, amountPaise: z.number().int().positive().max(1e10) }).parse(json);
    const r = await ingest(brandId, "api", { type: "order", click: b.clickId.toLowerCase(), orderId: b.orderId, amountPaise: b.amountPaise });
    return reply.code(r.duplicate ? 200 : 201).send(r);
  });
  app.post("/v1/orders/reverse", async (req) => {
    const { brandId, json } = await verify(req);
    return ingest(brandId, "api", { type: "cancel", orderId: z.object({ orderId }).parse(json).orderId });
  });
  app.post("/v1/orders/refund", async (req) => {
    const { brandId, json } = await verify(req);
    return ingest(brandId, "api", { type: "refund", ...z.object({ orderId, refundId: orderId, amountPaise: z.number().int().positive().max(1e10) }).parse(json) });
  });
  // Shopify and WooCommerce webhooks.
  const Id = z.object({ id: z.uuid() });
  app.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string" }, (_r, body, done) => done(null, body));
  app.post("/v1/hooks/:id", { bodyLimit: 2 * 1024 * 1024 }, async (req) => {
    const { id } = Id.parse(req.params), raw = typeof req.body === "string" ? req.body : "";
    // WooCommerce sends this unsigned when the webhook is saved, to see that something answers.
    if (/^webhook_id=\d+$/.test(raw)) return { ok: true };
    return { status: (await receive(id, ["shopify", "woocommerce"], { headers: req.headers, raw, query: {} })).status };
  });
  // Affiliate networks call an address, by GET or POST, with everything in it.
  app.route({ method: ["GET", "POST"], url: "/v1/postback/:id", logLevel: "silent", handler: async (req) => {
    const body = typeof req.body === "string" ? Object.fromEntries(new URLSearchParams(req.body)) : {};
    const query = Object.fromEntries(Object.entries({ ...body, ...(req.query as object) }).map(([k, v]) => [k, String(v)]));
    return { status: (await receive(Id.parse(req.params).id, ["network"], { headers: req.headers, raw: "", query })).status };
  } });
}
