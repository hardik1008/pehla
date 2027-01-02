import type { Environment } from "./config";
import { q, type Db } from "./db";
/** Addresses nobody can own (RFC 2606), so a person or shop using one is made up. */
const RESERVED = "(example|test|invalid|localhost)";
export const SAMPLE_USER = `(u.sample or coalesce(u.email ~* '[@.]${RESERVED}$', false))`;
export const SAMPLE_BRAND = `(b.sample or b.website_url ~* '/demo-store([?]|$)' or b.website_url ~* '^https?://([^/]*[.])?${RESERVED}(:[0-9]+)?(/|$)' or exists (select 1 from users u where u.id = b.owner_id and ${SAMPLE_USER}))`;
export const SAMPLE_CAMPUS = `(c.sample or c.slug like 'sample-%' or exists (select 1 from campus_domains d where d.campus_id = c.id and d.domain ~* '[.]${RESERVED}$'))`;
export const sampleCounts = async (db: Db) => (await q<{ people: number; startups: number; campuses: number }>(db, `select (select count(*) from users u where ${SAMPLE_USER}) people, (select count(*) from brands b where ${SAMPLE_BRAND}) startups, (select count(*) from campuses c where ${SAMPLE_CAMPUS}) campuses`))[0]!;
/** The label inside the database. Undefined when it was made before labels existed, or is empty. */
export async function labelOf(db: Db): Promise<Environment | undefined> {
  if (!(await q(db, "select to_regclass('environment') t"))[0].t) return undefined;
  return (await q(db, "select name from environment"))[0]?.name;
}
const wrong = (label: string, mine: string) => new Error(`This is the ${label} database, but the settings say ${mine}. Nothing was changed. Check DATABASE_URL and APP_ENV.`);
/** Before an update touches anything. */
export async function refuseOthers(db: Db, mine: Environment) { const label = await labelOf(db); if (label && label !== mine) throw wrong(label, mine); }
/** After the first update. A database with made-up people in it can never become the live one. */
export async function label(db: Db, mine: Environment) {
  if (await labelOf(db)) return;
  if (mine === "production") {
    const n = await sampleCounts(db);
    if (n.people + n.startups + n.campuses) throw new Error(`This database holds sample data (${n.people} people, ${n.startups} startups, ${n.campuses} campuses), so it can't be the production one. Start production from an empty database. Nothing was changed.`);
  }
  await db.query("insert into environment (name) values ($1)", [mine]);
}
/** Before the server takes its first request. */
export async function checkDatabase(db: Db, mine: Environment) {
  const label = await labelOf(db);
  if (label && label !== mine) throw wrong(label, mine);
  if (!label && mine !== "development") throw new Error(`The ${mine} database has no label. Run the database update first.`);
}
