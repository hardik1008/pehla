import { seal, unseal } from "./crypto";
import { pool, q, tx } from "./db";
/** Locks every stored secret again with the newest key. Afterwards the old keys can go. Safe to stop and run again. */
export async function reseal(): Promise<{ done: number; stuck: string[] }> {
  let done = 0; const stuck: string[] = [];
  for (const [table, col] of [["brands", "secret_enc"], ["gift_cards", "code_enc"]] as const)
    for (const { id } of await q(pool, `select id from ${table} where ${col} is not null order by id`)) await tx(async (c) => {
      const [r] = await q(c, `select ${col} v from ${table} where id = $1 for update`, [id]);
      if (!r?.v) return "gone";
      let plain: string; try { plain = unseal(r.v); } catch { return "stuck"; }
      await c.query(`update ${table} set ${col} = $2 where id = $1`, [id, seal(plain)]);
      return "done";
    }).then((how) => { if (how === "done") done++; else if (how === "stuck") stuck.push(`${table} ${id}`); });
  return { done, stuck };
}
