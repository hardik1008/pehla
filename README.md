# Pehla

Cashback marketplace for campus startups. Shoppers buy from student-built brands and get real money back. Founders pay only for orders. Anyone can share a link and earn. ("Pehla" is a working name, and all seeded startups are fictional.)

| Folder | What it is |
|---|---|
| `apps/api` | Fastify + PostgreSQL. Accounts, offers, clicks, orders, ledger, payouts, worker |
| `apps/web` | Next.js. Shop, wallet and founder studio |
| `apps/admin` | Next.js. The team's own app: reviews, stores, withdrawals, people, activity |
| `apps/mobile` | Expo app for iOS and Android |
| `packages/shared` | Types, money maths, API client and label artwork used everywhere |
| `packages/web-ui` | Styles, sign-in and forms shared by the two websites |

## Run it
Needs Node 22, pnpm 10 and PostgreSQL 15 or newer (`docker compose up -d` starts one).

```sh
pnpm install
cp apps/api/.env.example apps/api/.env   # then set APP_KEY: openssl rand -base64 32
pnpm seed      # creates tables and sample data
pnpm dev       # shop on :3000, admin on :3001, API on :4000
pnpm mobile    # then scan the code with Expo Go, or press i / a
```
On a real phone, copy `apps/mobile/.env.example` to `.env` and use your computer's network address.

Sign in as `student@campus.example`, `founder@campus.example` or `admin@campus.example`. In development the login code appears on screen.

## Check it
```sh
createdb -h localhost -U postgres pehla_test
pnpm typecheck && pnpm test
# These need Playwright, a seeded database and `pnpm dev` running
node e2e/stress.mjs    # awful content, tiny screens, double taps, a failing server
node e2e/smoke.mjs     # shopper and founder pages
node e2e/onboard.mjs   # a new startup from sign-up to refund, plus the admin app
node e2e/auth.mjs      # phone codes and passkeys
node e2e/push.mjs      # browser notifications
(cd apps/mobile && npx expo export -p web --output-dir ../../.mobile-preview) && node e2e/mobile.mjs
```

## Put it online
Three containers: `apps/api/Dockerfile`, `apps/web/Dockerfile` and `apps/admin/Dockerfile`, each built from the repository root. The admin app must sit under the shop's name (`example.com` and `admin.example.com`), because passkeys are tied to it. Admins can't open it without a passkey in production. Consider also limiting it to your office network or VPN.

See [architecture](docs/ARCHITECTURE.md), [store integration](docs/INTEGRATION.md), [push setup](docs/PUSH.md), [WhatsApp setup](docs/WHATSAPP.md), [comparison with CashKaro](docs/COMPARISON.md) and the [prompt pack](docs/PROMPTS.md).
