import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { config } from "./config";
export const sha256 = (s: string) => createHash("sha256").update(s).digest();
export const keyed = (s: string) => createHmac("sha256", config.key).update(s).digest();
export const token = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);
export function seal(text: string) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", config.key, iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
}
export function unseal(b: Buffer) {
  const d = createDecipheriv("aes-256-gcm", config.key, b.subarray(0, 12), { authTagLength: 16 });
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
}
export const signBody = (secret: string, timestamp: string, body: string) =>
  createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
