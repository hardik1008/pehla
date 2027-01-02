import { stat, writeFile } from "node:fs/promises";
import { appEnv } from "./config";
import { pool, q } from "./db";
import { checkDatabase } from "./environment";
import { hide, putBack, report, type Report } from "./sample-data";
/** pnpm data-report                                 shows what is made up, and changes nothing
 *  pnpm data-report --out report.md                the same, into a file
 *  pnpm data-report hide --reason "..." --backup <file> --by <your work email> --yes
 *  pnpm data-report undo <batch> --by <your work email> --yes */
const args = process.argv.slice(2), flag = (n: string) => args.includes(`--${n}`), value = (n: string) => { const i = args.indexOf(`--${n}`); return i < 0 ? undefined : args[i + 1]; }, rupees = (p: number) => `₹${(p / 100).toLocaleString("en-IN")}`;
const SAYS = { money: "Keep. It has orders or ledger entries", "real people": "Ask a person. Real people are linked to it", "no money": "Nothing in the books" };
function show(r: Report) {
  const many = (k: keyof typeof SAYS) => r.people.filter((x) => x.verdict === k), row = (...c: (string | number)[]) => `| ${c.join(" | ")} |`, head = (...c: string[]) => `${row(...c)}\n${row(...c.map(() => "---"))}`;
  return [`# Data report`, `Environment: **${r.environment ?? "no label yet"}**. Made ${r.at}. This is a dry run: it only read the database.`, `The books ${r.booksBalance ? "balance" : "DO NOT BALANCE. Stop and look into that first"}.`,
    `## Tables`, head("Table", "Rows", "Sample", "Sample joined to real", "Everything else"), ...r.tables.filter((t) => t.rows).map((t) => row(t.table, t.rows, t.sample, t.mixed, t.rows - t.sample - t.mixed)), ``, `Empty: ${r.tables.filter((t) => !t.rows).map((t) => t.table).join(", ") || "none"}.`,
    `## Sample startups (${r.startups.length})`, ...(r.startups.length ? [head("Startup", "Status", "Orders", "Ledger entries", "Funds", "Real people", "What to do"), ...r.startups.map((x) => row(x.name, x.status, x.orders, x.entries, rupees(x.heldPaise), x.real, SAYS[x.verdict]))] : ["None."]),
    `## Sample people (${r.people.length})`, ...(r.people.length ? [head("What to do", "People", "Balances"), ...(["money", "real people", "no money"] as const).map((k) => row(SAYS[k], many(k).length, rupees(many(k).reduce((n, x) => n + x.heldPaise, 0))))] : ["None."]),
    `## Sample campuses (${r.campuses.length})`, ...(r.campuses.length ? [head("Campus", "Real people", "Real startups"), ...r.campuses.map((x) => row(x.name, x.people, x.startups))] : ["None."]),
    `## Needs a person to decide (${r.unsure.length})`, ...(r.unsure.length ? [head("What", "Id", "Why"), ...r.unsure.map((x) => row(x.what, x.id, x.why))] : ["Nothing."]),
    `## What points at what`, `A row that "blocks deletion" can't be removed while something points at it.`, head("Table", "Points at", "If that is deleted"), ...r.links.map((x) => row(x.from, x.to, x.onDelete)), ``].join("\n");
}
/** Who is doing this, for the activity log. */
async function who() {
  const [u] = await q(pool, "select id from users where email = $1 and staff = 'admin' and blocked_at is null and deleted_at is null", [(value("by") ?? "").trim().toLowerCase()]);
  if (!u) throw new Error("Say who you are: --by <the work email of a super admin>"); return u.id as string;
}
async function main() {
  await checkDatabase(pool, appEnv);
  if (args[0] === "hide") {
    const reason = value("reason")?.trim() ?? "", backup = value("backup") ?? "";
    if (reason.length < 5) throw new Error('Say why: --reason "Getting ready for launch"');
    const file = backup ? await stat(backup).catch(() => null) : null;
    if (!file?.isFile() || file.size < 1000 || Date.now() - file.mtimeMs > 86_400_000) throw new Error("Name a backup from the last day: --backup deploy/backups/<file>.dump");
    const r = await report(), s = r.startups.filter((x) => x.verdict !== "real people" && x.status !== "suspended").length;
    if (!r.booksBalance) throw new Error("The books don't balance. Look into that first.");
    if (!flag("yes")) { console.log(`This would hide ${s} sample startups and the sample people in the ${appEnv} database. Nothing is deleted. Add --yes to do it.`); return; }
    const done = await hide(reason, backup, await who()); console.log(done ? `Hid ${done.startups} startups and ${done.people} people. To put them back: undo ${done.batch} --yes` : "There is nothing to hide."); return;
  }
  if (args[0] === "undo") {
    const id = Number(args[1]); if (!Number.isInteger(id) || id < 1) throw new Error("Which batch? undo 1 --yes");
    if (!flag("yes")) { const [b] = await q(pool, "select reason, created_at from sample_batches where id = $1", [id]); console.log(b ? `This would put back "${b.reason}" from ${b.created_at.toISOString()}. Add --yes to do it.` : "There is no batch with that number."); return; }
    const r = await putBack(id, await who()); console.log(`Put back ${r.startups} startups and ${r.people} people.${r.leftAlone ? ` ${r.leftAlone} had been changed since, so they were left alone.` : ""}`); return;
  }
  if (args[0] && !args[0].startsWith("--")) throw new Error("Use: nothing for the report, hide, or undo <batch>.");
  const text = show(await report()), out = value("out"); if (out) { await writeFile(out, text); console.log(`Wrote ${out}. Nothing was changed.`); } else console.log(text);
}
try { await main(); } catch (e) { console.error((e as Error).message); process.exitCode = 1; } finally { await pool.end(); }
