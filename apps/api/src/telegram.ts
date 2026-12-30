import { z } from "zod";
import { config } from "./config";
import { safeFetch } from "./connect/safe-fetch";
import { pool, q, tx } from "./db";
import { parsePost } from "./deal-parser";

/**
 * Reads deals from Telegram channels with a bot. A channel's owner adds the bot, so nobody's own account is signed in anywhere,
 * and the bot's token keeps working until it is replaced. Posts are a stranger's text: they are stored, shown to the team, and never obeyed.
 */
export const telegramOn = !!config.TELEGRAM_BOT_TOKEN;
const Chat = z.object({ id: z.number().int(), type: z.string(), title: z.string().default("Channel"), username: z.string().optional() });
const Entity = z.object({ type: z.string(), offset: z.number().int().min(0), length: z.number().int().min(0), url: z.string().optional() });
const Post = z.object({
  message_id: z.number().int(), date: z.number().int(), edit_date: z.number().int().optional(), chat: Chat,
  text: z.string().optional(), caption: z.string().optional(), entities: z.array(Entity).optional(), caption_entities: z.array(Entity).optional(),
  reply_markup: z.object({ inline_keyboard: z.array(z.array(z.object({ url: z.string().optional() }))) }).optional().catch(undefined),
});
const Member = z.object({ chat: Chat, new_chat_member: z.object({ status: z.string() }) });
type Post = z.infer<typeof Post>;
type Chat = z.infer<typeof Chat>;

let waitUntil = 0;
async function call(method: string, body: object): Promise<any> {
  // The token is part of the address, so the address must never reach a log or an alert.
  const res = await fetch(`${config.TELEGRAM_URL}/bot${config.TELEGRAM_BOT_TOKEN}/${method}`, { method: "POST", signal: AbortSignal.timeout(15_000), headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
    .catch(() => { throw new Error("Telegram didn’t answer."); });
  const r = (await res.json().catch(() => null)) as any;
  if (r?.ok) return r.result;
  const code = r?.error_code ?? res.status;
  if (code === 429) { waitUntil = Date.now() + Math.min(Number(r?.parameters?.retry_after) || 30, 3600) * 1000; return null; }
  if (code === 401 || code === 404) throw new Error("Telegram no longer accepts the bot’s token. Get a new one from @BotFather and put it in TELEGRAM_BOT_TOKEN.");
  if (code === 409) throw new Error("Something else is reading this bot’s messages: another server with the same token, or a webhook.");
  throw new Error(`Telegram answered ${code}.`);
}
const plain = (s: string, max: number) => (s as any).toWellFormed().replace(/[\u0000-\u001f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, " ").trim().slice(0, max);
// The bot's public number, not the secret half of its token. A new bot starts counting afresh.
const stateKey = () => `telegram:${config.TELEGRAM_BOT_TOKEN!.split(":")[0]}`;
type State = { offset?: number; at?: string; bot?: string };
export const botState = async (): Promise<State> => (telegramOn && (await q(pool, "select value from settings where key = $1", [stateKey()]))[0]?.value) || {};

/** Collects what's new. Telegram keeps posts for a day, so a short outage loses nothing, and reading one twice changes nothing. */
export async function readTelegram() {
  if (!telegramOn || Date.now() < waitUntil) return 0;
  const s = await botState();
  if (!s.bot) s.bot = (await call("getMe", {}))?.username;
  // After a quiet week Telegram may start numbering from anywhere, so an old place in the list can't be trusted.
  const fresh = s.at && Date.now() - Date.parse(s.at) < 5 * 86_400_000;
  const list = await call("getUpdates", { ...(fresh && s.offset ? { offset: s.offset } : {}), limit: 100, timeout: 0, allowed_updates: ["channel_post", "edited_channel_post", "my_chat_member"] });
  if (!Array.isArray(list)) return 0;
  for (const u of list) {
    const post = Post.safeParse(u.channel_post ?? u.edited_channel_post), member = Member.safeParse(u.my_chat_member);
    if (post.success && post.data.chat.type === "channel") await savePost(post.data, !u.channel_post);
    else if (member.success && member.data.chat.type === "channel") await saveMember(member.data.chat, member.data.new_chat_member.status);
  }
  const last = list.at(-1)?.update_id;
  await pool.query("insert into settings values ($1, $2) on conflict (key) do update set value = excluded.value", [stateKey(), JSON.stringify({ bot: s.bot, offset: Number.isInteger(last) ? last + 1 : s.offset, at: last === undefined ? s.at : new Date().toISOString() })]);
  return list.length;
}
/** Finds the channel, or puts a new one on the list for the team. A flood of made-up channels stops at fifty. */
async function channel(c: Chat): Promise<{ id: string; status: string } | undefined> {
  const title = plain(c.title, 120) || "Channel", username = c.username && /^\w{3,40}$/.test(c.username) ? c.username : null;
  const [had] = await q(pool, "update deal_channels set title = $2, username = $3 where chat_id = $1 returning id, status", [c.id, title, username]);
  if (had) return had;
  return (await q(pool, `insert into deal_channels (chat_id, title, username) select $1, $2, $3 where (select count(*) from deal_channels where status in ('waiting','gone')) < 50
    on conflict (chat_id) do update set title = excluded.title returning id, status`, [c.id, title, username]))[0];
}
async function saveMember(chat: Chat, status: string) {
  const c = await channel(chat);
  if (!c) return;
  const inside = status === "administrator" || status === "member" || status === "creator";
  // Taking the bot out takes its permission with it. Coming back means asking the team again.
  if (!inside) await setChannel(c.id, "gone"); else if (c.status === "gone") await setChannel(c.id, "waiting");
}
/** Turning a channel off, or losing it, also takes down what came from it. */
export async function setChannel(id: string, status: "waiting" | "on" | "off" | "gone", audit?: (c: import("pg").PoolClient) => Promise<unknown>) {
  return tx(async (c) => {
    const [r] = await q(c, "update deal_channels set status = $2 where id = $1 and ($2 <> 'on' or status <> 'gone') returning id", [id, status]);
    if (!r) return false;
    if (status === "off" || status === "gone") await c.query("update deals set status = 'ended' where channel_id = $1 and status in ('review','live')", [id]);
    await audit?.(c);
    return true;
  });
}
async function savePost(p: Post, edited: boolean) {
  const c = await channel(p.chat);
  if (c?.status !== "on") return;
  const d = parsePost({ text: p.text ?? p.caption ?? "", entities: p.entities ?? p.caption_entities ?? [], buttons: p.reply_markup?.inline_keyboard.flat().flatMap((b) => b.url ?? []) ?? [] });
  const posted = new Date(p.date * 1000), at = new Date((p.edit_date ?? p.date) * 1000);
  if (!edited) await pool.query("update deal_channels set last_post_at = greatest(last_post_at, $2) where id = $1", [c.id, posted]);
  await tx(async (db) => {
    const [had] = await q(db, "select * from deals where channel_id = $1 and message_id = $2 for update", [c.id, p.message_id]);
    if (had) {
      if (had.status === "rejected" || had.status === "ended" || (had.edited_at ?? had.posted_at) > at || !edited) return;
      // Edited until nothing is on offer any more, such as "expired".
      if (!d) return void await db.query("update deals set status = 'ended', edited_at = $2 where id = $1", [had.id, at]);
      if (had.body === d.body && had.source_url === d.url) return;
      // What shoppers see was approved as it was. Changed words, prices or links go back to a person.
      return void await db.query(`update deals set body = $2, source_url = $3, title = $4, url = $3, host = $5, link = 'new', price_paise = $6, was_paise = $7, code = $8, status = 'review', edited_at = $9, rev = rev + 1 where id = $1`,
        [had.id, d.body, d.url, d.title, d.host, d.pricePaise, d.wasPaise, d.code, at]);
    }
    if (!d || Date.now() - posted.getTime() > 3 * 86_400_000) return;
    await db.query(`insert into deals (channel_id, message_id, body, source_url, title, url, host, price_paise, was_paise, code, posted_at, edited_at) values ($1,$2,$3,$4,$5,$4,$6,$7,$8,$9,$10,$11) on conflict do nothing`,
      [c.id, p.message_id, d.body, d.url, d.title, d.host, d.pricePaise, d.wasPaise, d.code, posted, edited ? at : null]);
  });
}
/** Short links hide where they go. This follows a few at a time, so the team and shoppers see the real shop. */
export async function followLinks() {
  const list = await q(pool, "select id, source_url, rev from deals where status = 'review' and link = 'new' order by posted_at desc limit 5");
  await Promise.all(list.map(async (d) => {
    const end = await safeFetch(d.source_url, { maxBytes: 1024 }).then((r) => new URL(r.url), () => null), ok = !!end && end.href.length <= 2000;
    await pool.query("update deals set link = $4, url = coalesce($5, url), host = coalesce($6, host) where id = $1 and rev = $2 and source_url = $3 and status = 'review' and link = 'new'",
      [d.id, d.rev, d.source_url, ok ? "ok" : "unknown", ok ? end.href : null, ok ? end.hostname.replace(/^www\./, "") : null]);
  }));
  return list.length;
}
export async function tidyDeals() {
  await pool.query("update deals set status = 'ended' where status = 'live' and ends_at < now()");
  await pool.query("delete from deals where status in ('rejected','ended') and greatest(posted_at, approved_at, ends_at) < now() - interval '60 days'");
}
