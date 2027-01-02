import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { setSession, signInAs } from "../auth";
import { config } from "../config";
import { ingest } from "../connect/engine";
import { pool, q } from "../db";
import { HttpError, notFound } from "../errors";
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
  if (config.AUTO_LOGIN) app.post("/dev/login", async (req, reply) => {
    // Only pages opened on this computer, not another device on the same Wi-Fi.
    const from = req.headers.origin, email = from === config.ADMIN_ORIGIN ? config.ADMIN_EMAILS[0] : from === config.BUSINESS_ORIGIN ? config.AUTO_LOGIN_BUSINESS ?? config.AUTO_LOGIN : from === config.WEB_ORIGIN ? config.AUTO_LOGIN : undefined;
    if (!email) throw new HttpError(403, "bad_origin", "Request blocked.");
    const { user, token } = await signInAs(req, { email });
    setSession(reply, token);
    return { user };
  });
}
