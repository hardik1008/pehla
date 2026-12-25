import { createHmac } from "node:crypto";
import { config } from "./config";
import { same } from "./crypto";
/** `unsure`: we can't tell whether it went through, so only the same request with the same key may follow. */
export class PayError extends Error { constructor(public status: number, message: string, public field = "", public unsure = false) { super(message); } }
export const topupsOn = !!config.RAZORPAY_KEY_ID;
export const payoutsOn = topupsOn && !!config.RAZORPAYX_ACCOUNT;
export async function razorpay(method: "GET" | "POST", path: string, body?: string, headers: Record<string, string> = {}): Promise<any> {
  let res: Response, data: any;
  try {
    res = await fetch(`${config.RAZORPAY_URL}/v1${path}`, { method, body, signal: AbortSignal.timeout(20_000), redirect: "error",
      headers: { authorization: `Basic ${Buffer.from(`${config.RAZORPAY_KEY_ID}:${config.RAZORPAY_KEY_SECRET}`).toString("base64")}`, ...(body ? { "content-type": "application/json" } : {}), ...headers } });
    data = await res.json();
  } catch (e) { throw new PayError(0, `No clear answer: ${(e as Error).message}`, "", true); }
  if (!res.ok) throw new PayError(res.status, String(data?.error?.description ?? `Error ${res.status}`).slice(0, 300), String(data?.error?.field ?? ""), res.status >= 500);
  return data;
}
/** Several secrets may be valid at once, so one can be changed without losing messages. */
export const signedByRazorpay = (raw: string, sig: string) => config.RAZORPAY_WEBHOOK_SECRET.some((s) => same(Buffer.from(sig), Buffer.from(createHmac("sha256", s).update(raw).digest("hex"))));
