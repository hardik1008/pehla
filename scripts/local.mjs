// Runs all of Cashvapas on one computer, with its own database. Nothing else needs to be installed.
//   pnpm local            start, keeping what you did last time
//   pnpm local --fresh    start again from the sample data
import EmbeddedPostgres from "embedded-postgres";
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), home = path.join(root, ".local"), data = path.join(home, "db"), ready = path.join(home, "ready"), log = path.join(home, "db.log"), windows = process.platform === "win32";
process.chdir(root); mkdirSync(home, { recursive: true });
const DB = 5439, stop = (why) => { console.error(`\n${why}\n`); process.exit(1); };
// On Windows, Postgres refuses to run for an administrator unless its own starter gives up those rights first.
const control = windows ? (await import("@embedded-postgres/windows-x64")).pg_ctl : null;
const ctl = (...a) => spawnSync(control, ["-D", data, "-w", ...a], { stdio: "ignore" }).status === 0;
if (windows && existsSync(path.join(data, "postmaster.pid"))) ctl("stop", "-m", "fast"); // left behind when the window was closed
const free = (port) => new Promise((ok) => { const s = createServer(); s.once("error", () => ok(false)); s.listen(port, () => s.close(() => ok(true))); });
for (const p of [3000, 3001, 3002, 4000, DB]) if (!(await free(p))) stop(`Something is already using port ${p}. If Cashvapas is open in another window, close that first. Otherwise restart the computer and try again.`);
if (!existsSync("apps/api/.env")) copyFileSync("apps/api/.env.example", "apps/api/.env");
// A first start that was interrupted leaves half a database behind, so begin again.
if (process.argv.includes("--fresh") || !existsSync(ready)) { rmSync(ready, { force: true }); rmSync(data, { recursive: true, force: true }); }

let said = "";
const pg = new EmbeddedPostgres({ databaseDir: data, user: "postgres", password: "local", port: DB, persistent: true, initdbFlags: ["--encoding=UTF8", "--locale=C"], onLog: (m) => { said = (said + m).slice(-3000); }, onError: (e) => e && console.error(String(e)) });
const env = { ...process.env, APP_ENV: "development", DATABASE_URL: `postgres://postgres:local@localhost:${DB}/cashvapas`, NEXT_TELEMETRY_DISABLED: "1" };
const pnpm = process.env.npm_execpath?.match(/\.c?js$/) ? [process.execPath, process.env.npm_execpath] : null;
const args = (a) => pnpm ? [pnpm[0], [pnpm[1], ...a], { env, stdio: "inherit" }] : ["pnpm", a, { env, stdio: "inherit", shell: windows }];
let apps, ending = false;
async function end(code = 0) {
  if (ending) return; ending = true; console.log("\nStopping...");
  if (apps?.pid && apps.exitCode === null) { if (windows) spawnSync("taskkill", ["/pid", String(apps.pid), "/t", "/f"], { stdio: "ignore" }); else try { process.kill(-apps.pid, "SIGTERM"); } catch { /* already gone */ } }
  if (windows) ctl("stop", "-m", "fast"); else await pg.stop().catch(() => {}); process.exit(code);
}
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => end());
try {
  console.log("Starting the database...");
  if (!existsSync(ready)) await pg.initialise();
  if (!windows) await pg.start();
  else if (!ctl("start", "-l", log, "-o", `-p ${DB}`)) { said += existsSync(log) ? readFileSync(log, "utf8").slice(-3000) : ""; throw new Error("The database did not start."); }
  if (!existsSync(ready)) {
    const db = pg.getPgClient(); await db.connect(); await db.query("create database cashvapas"); await db.end(); console.log("Adding sample startups and orders...");
    if (spawnSync(...args(["--filter", "@cashvapas/api", "seed"])).status !== 0) throw new Error("The sample data could not be added.");
    writeFileSync(ready, "");
  } else {
    // The app had another name before December 2026. Keep the data of anyone who started it then.
    const db = pg.getPgClient(); await db.connect(); const names = (await db.query("select datname from pg_database")).rows.map((r) => r.datname);
    if (names.includes("pehla") && !names.includes("cashvapas")) await db.query("alter database pehla rename to cashvapas");
    await db.end();
    if (spawnSync(...args(["--filter", "@cashvapas/api", "migrate"])).status !== 0) throw new Error("The database could not be updated to this version.");
  }
} catch (e) { console.error(said); console.error(e ?? "The database did not start."); console.error("\nCashvapas could not start. Copy the lines above and send them to whoever is helping you."); await end(1); }
// In a group of their own on Mac and Linux, so stopping reaches every part.
const [cmd, list, opts] = args(["--parallel", "--filter", "@cashvapas/api", "--filter", "@cashvapas/web", "--filter", "@cashvapas/admin", "--filter", "@cashvapas/business", "dev"]);
apps = spawn(cmd, list, { ...opts, detached: !windows });
apps.on("exit", (code) => end(code ?? 0));
const up = async (url) => { for (let i = 0; i < 180 && !ending; i++) { try { if ((await fetch(url, { signal: AbortSignal.timeout(60_000) })).ok) return true; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 1000)); } return false; };
const all = (await Promise.all(["http://localhost:4000/readyz", "http://localhost:3000", "http://localhost:3001", "http://localhost:3002/login"].map(up))).every(Boolean);
if (!ending) console.log(all ? `
============================================================
 Cashvapas is running. Keep this window open.

 Shop          http://localhost:3000   student@campus.example
 Business app  http://localhost:3002   founder@campus.example
 Admin app     http://localhost:3001   admin@campus.example

 Sign in with Email. The code appears on the screen.
 To stop, press Ctrl+C or close this window.
============================================================
` : "\nIt is taking too long. Copy the lines above and send them to whoever is helping you.\n");
if (all && !process.env.CI) { const [c, a] = windows ? ["cmd", ["/c", "start", "", "http://localhost:3000"]] : [process.platform === "darwin" ? "open" : "xdg-open", ["http://localhost:3000"]]; spawn(c, a, { stdio: "ignore", detached: true }).on("error", () => {}).unref(); }
