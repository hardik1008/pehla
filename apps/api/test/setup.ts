// Runs before every test file. Tests wipe their database, so they only ever run on one that is for tests.
const url = new URL(process.env.DATABASE_URL!), name = url.pathname.slice(1);
if (!/(^|_)test(_|$)/.test(name)) throw new Error(`refusing to wipe "${name}": a test database has "test" as a word in its name`);
if (!["localhost", "127.0.0.1", "[::1]", "db"].includes(url.hostname)) throw new Error(`refusing to run tests on ${url.hostname}: they only run on this computer`);
const { default: pg } = await import("pg"), c = new pg.Client(process.env.DATABASE_URL); await c.connect();
try {
  if ((await c.query("select to_regclass('environment') t")).rows[0].t) { const label = (await c.query("select name from environment")).rows[0]?.name; if (label && label !== "testing") throw new Error(`refusing to wipe a ${label} database`); }
} finally { await c.end(); }
export {};
