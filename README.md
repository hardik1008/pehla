# Cashvapas

Cashback marketplace for campus startups. Shoppers buy from student-built brands and get real money back. Founders pay only for orders. Anyone can share a link and earn. Bigger stores such as Ajio, Flipkart and Amazon join through affiliate programmes, see [big stores](docs/BIG-STORES.md). All seeded startups are fictional.

| Folder | What it is |
|---|---|
| `apps/api` | Fastify + PostgreSQL. Accounts, offers, clicks, orders, ledger, payouts, worker |
| `apps/web` | Next.js. Shop and wallet, port 3000 |
| `apps/business` | Next.js. Cashvapas Business, where founders run their startup, port 3002 |
| `apps/admin` | Next.js. The team's own app: reviews, stores, withdrawals, people, activity |
| `apps/mobile` | Expo app for iOS and Android |
| `packages/shared` | Types, money maths, API client and label artwork used everywhere |
| `packages/web-ui` | Styles, sign-in and forms shared by the two websites |

## Run it
**Windows, the easy way:** double-click `start-windows.bat`. You don’t need to install anything first; Windows may ask permission to add a Microsoft part the database uses. The first start takes several minutes.

**Mac or Linux, or Windows with Node:** `pnpm install`, then `pnpm local`. It brings its own database, keeps your data in `.local`, and opens the shop. Add `--fresh` to start again with sample data.

### By hand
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

To skip signing in, set `AUTO_LOGIN=student@campus.example` in `apps/api/.env` and restart. The shop then opens as that person and the admin app as the first of `ADMIN_EMAILS`. To use another account, sign out and sign in; refreshing while signed out signs you back in. It only works on localhost and the server refuses to start with it in production. Leave it off for the `e2e` tests.

## Check it
```sh
createdb -h localhost -U postgres cashvapas_test
pnpm typecheck && pnpm test
# These need Playwright, a seeded database and `pnpm dev` running
node e2e/stress.mjs    # awful content, tiny screens, double taps, a failing server
node e2e/smoke.mjs     # shopper and founder pages
node e2e/onboard.mjs   # a new startup from sign-up to refund, plus the admin app
node e2e/startups.mjs  # a startup the team adds, until shoppers see it
node e2e/deals.mjs     # deals the team adds by hand
node e2e/stores.mjs    # Amazon and Flipkart, tracked deals, points and gift cards
node e2e/access.mjs    # roles: one sale seen from all three apps, and who is kept out
node e2e/rules.mjs     # a new startup's whole first week: offer rules, a seller's code, collecting later, patterns
node e2e/auth.mjs      # phone codes and passkeys
node e2e/push.mjs      # browser notifications
node e2e/money.mjs     # top-ups, sponsored places and withdrawals, see docs/PAYMENTS.md
node e2e/empty.mjs     # every page on a database with nothing in it: run pnpm migrate instead of pnpm seed first
(cd apps/mobile && npx expo export -p web --output-dir ../../.mobile-preview) && node e2e/mobile.mjs && node e2e/mobile-stall.mjs
```

## Put it online
`./deploy/start.sh` runs everything on one server and prints what is still missing for a public launch. Start with the [launch and funding plan](docs/LAUNCH-PLAN.md), then read [putting it online](docs/DEPLOY.md), [real money](docs/PAYMENTS.md) and [app stores](docs/APP-STORES.md).

**Want to try it all?** Follow the [test guide](docs/TEST-GUIDE.md).

**Is it ready?** [Launch readiness](docs/LAUNCH-READINESS.md) says what was proven and what stops a launch. With it go the [pilot plan](docs/PILOT.md), [runbooks](docs/RUNBOOKS.md), [known issues](docs/KNOWN-ISSUES.md) and the [changelog](CHANGELOG.md).

Also see [money rules](docs/MONEY-RULES.md), [orders and QR codes](docs/ORDERS-DESIGN.md), [security and privacy](docs/SECURITY.md), [architecture](docs/ARCHITECTURE.md), [environments and sample data](docs/ENVIRONMENTS.md), [where every number comes from](docs/METRICS.md), [the three apps and who can do what](docs/THREE-APPS.md), [store integration](docs/INTEGRATION.md), [push setup](docs/PUSH.md), [WhatsApp setup](docs/WHATSAPP.md), [big stores](docs/BIG-STORES.md), [comparison with CashKaro](docs/COMPARISON.md) and the [prompt pack](docs/PROMPTS.md).
