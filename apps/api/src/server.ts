import { buildApp } from "./app";
import { config } from "./config";
import { pool } from "./db";
import { startWorker } from "./worker";
const app = await buildApp();
const stopWorker = startWorker(app.log);
await app.listen({ port: config.PORT, host: "0.0.0.0" });
let closing = false;
for (const s of ["SIGTERM", "SIGINT"] as const) process.on(s, async () => {
  if (closing) return; closing = true;
  await app.close(); await stopWorker(); await pool.end(); process.exit(0);
});
