import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { pool, q } from "../db";
import { notFound } from "../errors";
import { recordOrder } from "../rewards";
/** Never loaded in production. Lets the sample shop at /demo-store place an order. */
export async function devRoutes(app: FastifyInstance) {
  app.post("/dev/order", async (req) => {
    const b = z.object({ clickId: z.uuid(), amountPaise: z.number().int().positive() }).parse(req.body);
    const [k] = await q(pool, "select brand_id from clicks where id = $1", [b.clickId]);
    if (!k) throw notFound();
    return recordOrder(k.brand_id, { ...b, orderId: `demo-${randomUUID().slice(0, 8)}` });
  });
}
