# Measuring speed

Only for a throwaway database on your own computer. `fill.sql` refuses any database without "load" in its name.

1. Make a database such as `cashvapas_load`, then run `pnpm migrate` and `pnpm seed` with `DATABASE_URL` pointing at it.
2. Run `tools/load/fill.sql` on it. It takes about half a minute and checks that the books add up.
3. Start the API on it with `PORT=4200`.
4. `node tools/load/run.mjs 50 6` asks as 50 people at once, 6 seconds for each action.

The last results are in [launch readiness](../../docs/LAUNCH-READINESS.md#speed).
