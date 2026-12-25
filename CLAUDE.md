# Working on Pehla
- Money is integer paise, rates are integer basis points. Never use floats for money.
- Balances change only through `post()` in `apps/api/src/ledger.ts`. Every journal has a unique `ref` and sums to zero.
- New money flows need tests for: repeats, parallel calls, reversal, and `ledgerIsSound()`.
- Never edit an applied migration. Add the next numbered file.
- Validate input with zod at the route. Throw `HttpError` with a message a shopper could act on.
- Endpoints go in `packages/shared/src/client.ts` so web and mobile stay in step.
- Interface copy is plain and in sentence case. Colours and artwork come from `label.ts` and `globals.css`.
- Before finishing: `pnpm typecheck && pnpm test`, then `node e2e/smoke.mjs` for interface changes, and look at the screenshots.
