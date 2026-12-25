import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ingest } from "../connect/engine";
import { pool, q } from "../db";
import { notFound } from "../errors";
/** Never loaded in production. Lets the sample shop at /demo-store behave like a connected store. */
export async function devRoutes(app: FastifyInstance) {
  app.post("/dev/order", async (req) => {
    const b = z.object({ clickId: z.uuid(), amountPaise: z.number().int().positive() }).parse(req.body);
    const [k] = await q(pool, "select brand_id, is_test from clicks where id = $1", [b.clickId]);
    if (!k) throw notFound();
    const orderId = `demo-${randomUUID().slice(0, 8)}`, send = () => ingest(k.brand_id, "api", { type: "order", click: b.clickId, orderId, amountPaise: b.amountPaise });
    const r = await send();
    if (k.is_test) { await send(); await ingest(k.brand_id, "api", { type: "cancel", orderId }); }
    return r;
  });
}
