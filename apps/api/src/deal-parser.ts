/** Works out what a pasted message is selling, by plain rules. The team sees the original next to the result and can correct it. */
export type Parsed = { title: string; url: string; host: string; pricePaise: number | null; wasPaise: number | null; code: string | null; body: string };
type Entity = { type: string; offset: number; length: number; url?: string };
type Input = { text: string; entities?: Entity[]; buttons?: string[] };
const LINK = /\b(?:https?:\/\/|www\.)[^\s<>"'“”]+/gi;
// Links to other chats aren't deals.
const CHATS = /(^|\.)(t\.me|telegram\.(me|org|dog)|chat\.whatsapp\.com)$/i;
const HIDDEN = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
function link(raw: string): URL | null {
  try {
    const s = raw.trim().replace(/[).,!*_\]]+$/, ""), u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`);
    if (u.protocol === "http:") u.protocol = "https:";
    if (u.protocol !== "https:" || u.username || u.password || u.port || !/\.[a-z][a-z0-9-]+$/i.test(u.hostname) || CHATS.test(u.hostname) || u.href.length > 2000) return null;
    return u;
  } catch { return null; }
}
const PRICE = /(?:₹|\brs\b\.?|\binr\b)\s*(\d[\d,]{0,11})(?:\.(\d{1,2}))?|\b(\d[\d,]{0,11})\s*\/-/gi;
function prices(text: string, struck: Entity[]) {
  let price: number | null = null, was: number | null = null, end = 0;
  for (const m of text.matchAll(PRICE)) {
    const before = text.slice(Math.max(end, m.index - 24), m.index).toLowerCase(), after = text.slice(m.index + m[0].length, m.index + m[0].length + 14).toLowerCase();
    end = m.index + m[0].length;
    const paise = Number((m[1] ?? m[3])!.replace(/,/g, "")) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
    if (paise <= 0 || paise > 1e10) continue;
    // "₹200 off" and "on orders above ₹999" are conditions, not what it costs.
    if (/^\s*(off\b|cashback|back\b|discount|coupon)/.test(after) || /\b(off|save|cashback|upto|up to|above|over|minimum|min\.?|extra|flat|delivery|shipping|worth of)\s*(of|is|:|-|@)?\s*$/.test(before)) continue;
    if (/\b(mrp|was|worth|regular|original|actual|instead of|earlier|list price)\b[^\p{L}\d]*(price)?[^\p{L}\d]*$/u.test(before) || struck.some((s) => s.offset <= m.index && s.offset + s.length >= end)) was ??= paise;
    else price ??= paise;
  }
  return { pricePaise: price, wasPaise: price && was && was > price ? was : null };
}
const NOISE = /^(((loot|hot|big|mega|best|super|today'?s?|new|live|grab|lowest|deal|offer|price|alert|fast|hurry|steal)\W*)+(of the day|now)?|(buy|shop|order|grab|get|click|check|link|apply|claim)( (it|now|here|link|fast|this|on|at|the|from|deal|offer))*)\W*$/i;
function titleOf(text: string) {
  for (const line of text.split("\n")) {
    const t = line.replace(/[#@][\p{L}\d_]+/gu, " ").replace(/[\p{Extended_Pictographic}\u{1f3fb}-\u{1f3ff}\u{1f1e6}-\u{1f1ff}\ufe0f\u20e3]/gu, " ").replace(/\s+/g, " ").replace(/^[^\p{L}\p{N}₹]+|[\s:|\-–—>*_~]+$/gu, "");
    if (/\p{L}[\p{L}\p{M}]{2}/u.test(t) && !NOISE.test(t)) return t.length <= 120 ? t : `${t.slice(0, 118).replace(/\s+\S*$/, "")}…`;
  }
  return null;
}
export function parsePost({ text: raw, entities = [], buttons = [] }: Input): Parsed | null {
  const text = (raw as any).toWellFormed().slice(0, 5000) as string;
  const found: string[] = [];
  for (const e of entities) if (e.type === "text_link" && e.url) found.push(e.url); else if (e.type === "url") found.push(text.slice(e.offset, e.offset + e.length));
  const url = [...found, ...(text.match(LINK) ?? []), ...buttons].map(link).find(Boolean);
  if (!url) return null;
  let words = text.replace(LINK, " ");
  for (const f of found) words = words.replaceAll(f, " ");
  words = words.replace(HIDDEN, "");
  const host = url.hostname.replace(/^www\./, "");
  const code = text.match(/\b(?:[Cc]ode|CODE|[Cc]oupon|COUPON)\b(?:\s+(?:is|code|CODE|Code))?\s*[:\-–=]?\s*["'“`*]*([A-Z0-9][A-Z0-9_-]{2,19})\b/)?.[1] ?? null;
  return { url: url.href, host, title: titleOf(words) ?? `Deal at ${host}`, ...prices(text, entities.filter((e) => e.type === "strikethrough")), code, body: text.replace(HIDDEN, "").trim() };
}
