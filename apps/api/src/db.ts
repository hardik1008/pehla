import pg from "pg";
import { config } from "./config";
pg.types.setTypeParser(20, (v) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new Error("bigint out of range");
  return n;
});
pg.types.setTypeParser(1700, Number);
export const pool = new pg.Pool({ connectionString: config.DATABASE_URL, max: 20, statement_timeout: 5_000, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 8_000 });
pool.on("error", (e) => console.error("idle database client error", e.message));
export type Db = pg.Pool | pg.PoolClient;

export async function q<T = any>(db: Db, text: string, values: unknown[] = []): Promise<T[]> {
  return (await db.query(text, values)).rows as T[];
}
/** Runs fn in one transaction. If the database had to stop it to untangle two that clashed, it runs again, so fn must only touch the database. */
export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    try { return await once(fn); } catch (e: any) {
      if (tries >= 4 || (e.code !== "40P01" && e.code !== "40001")) throw e;
      await new Promise((r) => setTimeout(r, Math.random() * 50 * tries));
    }
  }
}
async function once<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  let broken: Error | undefined;
  try {
    await c.query("begin");
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback").catch((r) => { broken = r; });
    throw e;
  } finally { c.release(broken); }
}
