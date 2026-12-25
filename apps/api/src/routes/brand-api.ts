import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { same, signBody, unseal } from "../crypto";
import { pool, q } from "../db";
import { HttpError } from "../errors";
import { recordOrder, reverseOrder } from "../rewards";

/** Server-to-server API that startups call when an order is placed or cancelled. See docs/INTEGRATION.md. */
export async function brandApiRoutes(app: FastifyInstance) {
  // The signature covers the exact bytes sent, so keep the raw body here.
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "string" }, (_r, body, done) => done(null, body));
  const denied = () => new HttpError(401, "bad_signature", "Check your brand id, secret and timestamp.");
  async function verify(req: FastifyRequest) {
    const id = req.headers["x-pehla-brand"], ts = req.headers["x-pehla-timestamp"], sig = req.headers["x-pehla-signature"];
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
    const r = await recordOrder(brandId, z.object({ clickId: z.uuid(), orderId, amountPaise: z.number().int().positive().max(1e10) }).parse(json));
    return reply.code(r.duplicate ? 200 : 201).send(r);
  });
  app.post("/v1/orders/reverse", async (req) => {
    const { brandId, json } = await verify(req);
    return reverseOrder(brandId, z.object({ orderId }).parse(json).orderId);
  });
}
