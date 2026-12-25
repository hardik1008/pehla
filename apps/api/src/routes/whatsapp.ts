import type { FastifyInstance } from "fastify";
import { createHmac } from "node:crypto";
import { config } from "../config";
import { same } from "../crypto";
import { pool } from "../db";
import { HttpError } from "../errors";
import { answerByPhone } from "../missing";
import { sendWhatsappReply, whatsappReady } from "../whatsapp";
/** Meta calls this with delivery results and replies. */
export async function whatsappRoutes(app: FastifyInstance) {
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "string", bodyLimit: 3 * 1024 * 1024 }, (_r, body, done) => done(null, body));
  app.get("/v1/whatsapp/webhook", async (req, reply) => {
    const p = req.query as Record<string, string>, want = config.WHATSAPP_VERIFY_TOKEN;
    if (!want || p["hub.mode"] !== "subscribe" || !same(Buffer.from(String(p["hub.verify_token"])), Buffer.from(want))) throw new HttpError(403, "forbidden", "Wrong verify token.");
    return reply.type("text/plain").send(String(p["hub.challenge"]));
  });
  app.post("/v1/whatsapp/webhook", { config: { rateLimit: false } }, async (req) => {
    const secret = config.WHATSAPP_APP_SECRET, sig = String(req.headers["x-hub-signature-256"] ?? "");
    if (!secret || !same(Buffer.from(sig), Buffer.from(`sha256=${createHmac("sha256", secret).update(String(req.body ?? "")).digest("hex")}`))) throw new HttpError(401, "bad_signature", "Bad signature.");
    const body = JSON.parse(req.body as string);
    for (const v of (body.entry ?? []).flatMap((e: any) => e.changes ?? []).map((c: any) => c.value ?? {})) {
      for (const s of v.statuses ?? []) if (s.status === "failed")
        await pool.query("update deliveries set status = 'dead', last_error = $2 where external_id = $1", [s.id, String(s.errors?.[0]?.title ?? "failed").slice(0, 300)]);
      for (const m of v.messages ?? []) {
        const said = String(m.text?.body ?? m.button?.text ?? "").trim().toUpperCase();
        // The signature proves Meta sent this, and Meta knows whose phone it came from.
        const answer = /^order:(yes|no):([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.exec(String(m.button?.payload ?? ""));
        if (answer && m.from) {
          const reply = await answerByPhone(`+${m.from}`, answer[2]!, answer[1] === "yes");
          if (reply && whatsappReady) await sendWhatsappReply(`+${m.from}`, reply).catch((e) => req.log.warn(e, "whatsapp reply"));
        }
        if (["STOP", "UNSUBSCRIBE"].includes(said) && m.from) await pool.query("update users set whatsapp_at = null where phone = $1", [`+${m.from}`]);
      }
    }
    return { ok: true };
  });
}
