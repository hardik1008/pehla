# Pehla

Cashback marketplace for campus startups. Shoppers buy from student-built brands and get real money back. Founders pay only for orders. Anyone can share a link and earn. ("Pehla" is a working name, and all seeded startups are fictional.)

| Folder | What it is |
|---|---|
| `apps/api` | Fastify + PostgreSQL. Accounts, offers, clicks, orders, ledger, payouts, worker |
| `apps/web` | Next.js. Shop, wallet, founder studio, admin |
| `apps/mobile` | Expo app for iOS and Android |
| `packages/shared` | Types, money maths, API client and label artwork used by all three |

## Run it
Needs Node 22, pnpm 10 and PostgreSQL 15 or newer (`docker compose up -d` starts one).

```sh
pnpm install
cp apps/api/.env.example apps/api/.env   # then set APP_KEY: openssl rand -base64 32
pnpm seed      # creates tables and sample data
pnpm dev       # web on :3000, API on :4000
pnpm mobile    # then scan the code with Expo Go, or press i / a
```
On a real phone, copy `apps/mobile/.env.example` to `.env` and use your computer's network address.

Sign in as `student@campus.example`, `founder@campus.example` or `admin@campus.example`. In development the login code appears on screen.

## Check it
```sh
createdb -h localhost -U postgres pehla_test
pnpm typecheck && pnpm test
node e2e/smoke.mjs     # needs Playwright, a seeded database and `pnpm dev` running
```
See [architecture](docs/ARCHITECTURE.md), [store integration](docs/INTEGRATION.md), [push setup](docs/PUSH.md) and the [prompt pack](docs/PROMPTS.md).
