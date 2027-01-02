import { inr, pct } from "@cashvapas/shared";
import { config } from "./config";
import type { EventType } from "./events";

/** An error that trying again can't fix. */
export class Permanent extends Error {}
export const whatsappReady = !!config.WHATSAPP_TOKEN;
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });

type Template = { name: string; category: "UTILITY" | "MARKETING"; text: string; path?: string; button?: string; example: string[]; params: (d: any) => string[]; /** Buttons that answer us, and what each one sends back. */ replies?: { text: string; payload: (d: any) => string }[] };
/** WhatsApp only delivers wording that Meta approved in advance. `pnpm --filter @cashvapas/api whatsapp-templates` submits these. */
export const TEMPLATES: Partial<Record<EventType, Template>> = {
  "cashback.unlocked": { name: "cashback_unlocked", category: "UTILITY", text: "Your cashback of {{1}} from your {{2}} order is unlocked and ready to withdraw.", path: "/wallet", button: "Open wallet", example: ["₹216", "Tapri Labs"], params: (d) => [inr(d.paise), d.brand] },
  "payout.paid": { name: "payout_paid", category: "UTILITY", text: "We sent {{1}} to {{2}} for your Cashvapas withdrawal.", path: "/wallet", button: "Open wallet", example: ["₹500", "name@bank"], params: (d) => [inr(d.paise), d.upi] },
  "payout.failed": { name: "payout_failed", category: "UTILITY", text: "Your withdrawal of {{1}} to {{2}} didn't go through. The money is back in your Cashvapas wallet.", path: "/wallet", button: "Try again", example: ["₹500", "name@bank"], params: (d) => [inr(d.paise), d.upi] },
  "brand.first_order": { name: "first_order", category: "UTILITY", text: "Your startup {{1}} got its first order from Cashvapas, worth {{2}}. Open the studio to see it.", path: "/studio", button: "Open studio", example: ["Tapri Labs", "₹540"], params: (d) => [d.brand, inr(d.paise)] },
  "brand.low_funds": { name: "low_funds", category: "UTILITY", text: "Funds for {{1}} are down to {{2}} on Cashvapas. Your offers hide when they run out.", path: "/studio", button: "Open studio", example: ["Tapri Labs", "₹420"], params: (d) => [d.brand, inr(d.paise)] },
  "order.claimed": { name: "order_claimed_2", category: "UTILITY", text: "A customer with code {{1}} says they paid {{2}} to {{3}}. Did you get this order? If you don't answer within 72 hours, our team decides.", example: ["K7M2QX", "₹540", "Tapri Labs"], params: (d) => [d.code, inr(d.paise), d.brand],
    replies: [{ text: "Yes, I got it", payload: (d) => `order:yes:${d.id}` }, { text: "No", payload: (d) => `order:no:${d.id}` }] },
  "drop.soon": { name: "drop_soon", category: "MARKETING", text: "The drop you asked about starts soon: {{1}} back at {{2}} from {{3}}, for the first {{4}} buyers. Reply STOP to stop these messages.", path: "/", button: "See the drop", example: ["45%", "Tapri Labs", "7:00 pm", "50"], params: (d) => [pct(d.bps), d.brand, time(d.startsAt), String(d.slots)] },
};
const texts = (values: string[]) => values.map((text) => ({ type: "text", text }));

// Not on WhatsApp, opted out of marketing, can't receive this type, template missing, paused or mismatched.
const HOPELESS = new Set([131026, 131050, 131051, 132000, 132001, 132015, 132016]);
const send = (to: string, name: string, components: unknown[]) => deliver(to, { type: "template", template: { name, language: { code: "en" }, components } });
/** Plain words are only allowed within a day of them writing to us, so this is only for answering. */
export const sendWhatsappReply = (to: string, body: string) => deliver(to, { type: "text", text: { body } });
async function deliver(to: string, content: object): Promise<string> {
  const res = await fetch(`https://graph.facebook.com/${config.WHATSAPP_VERSION}/${config.WHATSAPP_PHONE_ID}/messages`, {
    method: "POST", signal: AbortSignal.timeout(10_000), headers: { authorization: `Bearer ${config.WHATSAPP_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: to.slice(1), ...content }),
  });
  const j = (await res.json().catch(() => null)) as any;
  if (res.ok && j?.messages?.[0]?.id) return j.messages[0].id;
  const message = `WhatsApp ${j?.error?.code ?? res.status}: ${j?.error?.message ?? "no reply"}`;
  throw HOPELESS.has(j?.error?.code) ? new Permanent(message) : new Error(message);
}
export const sendWhatsappCode = (to: string, code: string) => send(to, "login_code", [{ type: "body", parameters: texts([code]) }, { type: "button", sub_type: "url", index: "0", parameters: texts([code]) }]);
export function sendWhatsappUpdate(to: string, type: EventType, data: unknown): Promise<string> {
  const t = TEMPLATES[type];
  if (!t) throw new Permanent(`no WhatsApp template for ${type}`);
  return send(to, t.name, [{ type: "body", parameters: texts(t.params(data)) }, ...(t.replies ?? []).map((r, i) => ({ type: "button", sub_type: "quick_reply", index: String(i), parameters: [{ type: "payload", payload: r.payload(data) }] }))]);
}
