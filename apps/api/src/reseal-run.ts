import { config } from "./config";
import { pool } from "./db";
import { reseal } from "./reseal";
if (!config.SECRETS_KEY) { console.log("Set SECRETS_KEY first. See docs/DEPLOY.md."); process.exit(1); }
const { done, stuck } = await reseal();
console.log(`${done} secrets now use SECRETS_KEY.`);
if (stuck.length) console.log(`None of the keys opens these. Keep the old keys, and look for a missing one:\n${stuck.join("\n")}`);
await pool.end(); process.exit(stuck.length ? 1 : 0);
