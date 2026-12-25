import { config } from "./config";
import { TEMPLATES } from "./whatsapp";
if (!config.WHATSAPP_TOKEN || !config.WHATSAPP_ACCOUNT_ID) throw new Error("Set the WHATSAPP_ values first. See docs/WHATSAPP.md.");
const all = [
  { name: "login_code", language: "en", category: "AUTHENTICATION", components: [{ type: "BODY", add_security_recommendation: true }, { type: "FOOTER", code_expiration_minutes: 10 }, { type: "BUTTONS", buttons: [{ type: "OTP", otp_type: "COPY_CODE" }] }] },
  ...Object.values(TEMPLATES).map((t) => ({ name: t.name, language: "en", category: t.category, components: [{ type: "BODY", text: t.text, example: { body_text: [t.example] } }, { type: "BUTTONS", buttons: t.replies ? t.replies.map((r) => ({ type: "QUICK_REPLY", text: r.text })) : [{ type: "URL", text: t.button, url: config.WEB_ORIGIN + t.path }] }] })),
];
for (const t of all) {
  const r = await fetch(`https://graph.facebook.com/${config.WHATSAPP_VERSION}/${config.WHATSAPP_ACCOUNT_ID}/message_templates`, { method: "POST", headers: { authorization: `Bearer ${config.WHATSAPP_TOKEN}`, "content-type": "application/json" }, body: JSON.stringify(t) });
  const j = (await r.json()) as any;
  console.log(t.name, r.ok ? j.status : `failed: ${j.error?.error_user_msg ?? j.error?.message}`);
}
