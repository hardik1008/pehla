import type { FastifyInstance } from "fastify";
import { HttpError } from "../errors";
import { razorpayEvent } from "../money";
import { signedByRazorpay } from "../razorpay";
/** Razorpay calls this for top-ups and withdrawals. It repeats a message until we answer 200. */
export async function razorpayRoutes(app: FastifyInstance) {
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "string", bodyLimit: 1024 * 1024 }, (_r, body, done) => done(null, body));
  app.post("/v1/razorpay/webhook", { config: { rateLimit: false } }, async (req) => {
    const raw = String(req.body ?? "");
    if (!signedByRazorpay(raw, String(req.headers["x-razorpay-signature"] ?? ""))) throw new HttpError(401, "bad_signature", "Bad signature.");
    let body: unknown;
    try { body = JSON.parse(raw); } catch { throw new HttpError(400, "invalid", "That isn’t valid JSON."); }
    await razorpayEvent(body);
    return { ok: true };
  });
}
