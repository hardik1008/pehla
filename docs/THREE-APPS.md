# Cashvapas architecture: three apps, one system

Three apps share one API, one PostgreSQL database, one way of signing in and one set of money rules. Each app is built and deployed on its own and has its own address and menu.

## What exists today

| | Customer | Business | Admin |
|---|---|---|---|
| For | Students and other buyers | Startups and their employees | The Cashvapas team |
| Code | `apps/web`, `apps/mobile` | `apps/business` | `apps/admin` |
| Local address | `localhost:3000` | `localhost:3002` | `localhost:3001` |
| Live address, set by | `WEB_ORIGIN` | `BUSINESS_ORIGIN` | `ADMIN_ORIGIN` |
| Suggested live address | `cashvapas.com` | `vendors.cashvapas.com` or `business.cashvapas.com` | `admin.cashvapas.com` |
| Forwards admin calls to the API | No, answers 404 | No, answers 404 | Yes |

No domain is set up yet. Any three addresses under one name work, because they are settings and not code.

| Shared part | Where |
|---|---|
| API and every business rule | `apps/api` |
| Database, changed only by numbered files | `apps/api/migrations` |
| Types, API client, rates and team roles | `packages/shared` |
| Sign-in, confirm dialog, form fields, artwork and colours | `packages/web-ui` |

## Current and target

| Topic | Before this work | Now | Later |
|---|---|---|---|
| Apps | Three, already separate | The same three | The same |
| API and database | One of each | One of each | The same |
| Cashvapas team | One role that could do everything | Operations, admin, super admin | A second approval for large amounts |
| Losing team access | Only after the session ended | On the next request | The same |
| Startups | One person each | An owner, plus employees who enter sales | A manager role, several startups per person |
| Record of actions | Team actions | Team actions, plus sales and team changes inside each startup. Nobody can edit either | Exports |
| Products, QR codes, orders | None | Built, see [orders](ORDERS-DESIGN.md) | Online checkout, see "What is missing" |

## Menus

| Customer | Business, owner | Business, employee | Admin |
|---|---|---|---|
| Home | Home | Orders | Overview |
| Explore | Orders | New sale | Startups: to review, stores, deals |
| Wallet (becomes Rewards) | Offers | More | Customers: orders, people, patterns, messages, product reviews |
| Profile | Money | | Money: withdrawals, to approve, gift cards, bank match |
| Saved, updates | Your page, places, products, how you take orders, team, help | | Platform: growth, campuses, team, activity, system |

A section appears only when something real is behind it. An empty one says so, and never shows made-up numbers.

## Who can do what

The API checks every request. Hiding a button in an app is only a courtesy.

### The Cashvapas team

| | Operations | Admin | Super admin |
|---|---|---|---|
| Approve or suspend startups, offers and drops | Yes | Yes | Yes |
| Answer disputes and messages, remove reviews, look people and orders up | Yes | Yes | Yes |
| See patterns, and write down what was decided | Yes | Yes | Yes |
| Change what a page shows about contact and placement | Yes | Yes | Yes |
| Publish deals | Yes | Yes | Yes |
| Add funds, settle withdrawals and gift cards, pause payouts, download money reports | No | Yes | Yes |
| Block people | No | Yes | Yes |
| Campuses, partner stores and their rates | No | Yes | Yes |
| Business numbers and the activity list | No | Yes | Yes |
| System, backups and bank match | No | Yes | Yes |
| Decide who is on the team | No | No | Yes |

- Super admins are the addresses in `ADMIN_EMAILS` on the server. Nobody can make one from inside the app.
- In production everyone on the team needs a passkey, and a session lasts 12 hours at most.
- Money, blocking and role changes ask for a fresh check that it's really them.
- The rules are in `packages/shared/src/access.ts`. Each admin route names the permission it needs through `requireStaff`.

### Startups and shoppers

| | Shopper | Employee | Owner |
|---|---|---|---|
| Shop, earn cashback, withdraw, review | Yes | Yes, but not at the startup they work for | Yes, but not at their own startup |
| Enter a sale, show a code for one, confirm, decline, hand over, mark returns | No | For their startup | For their startup |
| See what an order cost, and who entered it | No | No | Yes |
| Answer missing orders and reviews | No | No | Yes |
| Offers, drops, products, places, printed codes, photos, store connection, money, team | No | No | Yes |
| Anything in Admin | No | No | No |

- An employee starts as an invitation to an email address. It counts only after that person signs in with that address and accepts.
- A person can own or work for one startup. Someone with a role on the Cashvapas team can't do either.
- An employee can't enter a sale made with their own code.
- Founder routes find the startup through `myBrand`, which refuses employees. Only the sales routes use `mySales`, which lets them in. A new founder route is therefore closed to employees unless someone opens it on purpose.

## What is written down

| Record | Holds | Who reads it |
|---|---|---|
| `audit_log` | Every action of our team: who, what, whom, the reason, and what changed | Admins, under **Activity** |
| `brand_activity` | Inside a startup: sales, returns, offers, places, products, team | The owner, and our team on the startup's page |
| `order_events` | Each step of an in-person order | The customer, the seller and our team, each in their own words |
| `offer_terms` | Every version of every offer | Our team |
| `journals` and `entries` | Every movement of money | Statements, Growth and the bank match |

- The database refuses to change or delete any of these rows, and the app's own sign-in has no right to try.
- The line is written in the same step as the change. If one fails, neither happens.
- Looking at private lists, such as people and patterns, is written down too.
- Actions that hurt someone, such as suspending, refusing and blocking, need a reason. The person is told it.

## How one change reaches every app

| What happens | Shopper sees | Business sees | Admin sees |
|---|---|---|---|
| A startup signs up | Nothing | "Being checked" | It appears under To review |
| The team approves it and its offer, it has funds and its orders work | The startup and its offer | "Selling" | "Selling" |
| A sale is entered | Cashback on its way | The order, its cost and who entered it | The order in the seller's record |
| The sale is returned | Cashback cancelled | "Returned", no cost | The return in the seller's record |
| The team suspends the startup | It disappears | "Hidden", with what to do | "Suspended", and who did it |

All of them read the same rows. No app keeps its own copy or works out cashback itself.

## Database changes in this step

`013_teams.sql` only adds. It removes nothing and changes no existing row.

| Change | Why |
|---|---|
| `users.staff` | The operations or admin role |
| `brand_members` | Employees and waiting invitations |
| `brand_activity` | Who in a startup did what |
| Triggers on `brand_activity` and `audit_log` | Their rows can't be edited or deleted |

The older `users.role` column stays, but nothing decides access with it any more.

## New addresses in the API

| Address | Who |
|---|---|
| `GET` and `POST /v1/admin/team` | Super admin |
| `GET` and `POST /v1/studio/team`, `POST /v1/studio/team/:id/remove` | Owner |
| `POST /v1/studio/invites/:id` | The invited person |
| `POST /v1/studio/team/leave` | Employee |

`GET /v1/studio` now also answers with `workplace` for employees and `invites` for invited people.

## Tests

- `apps/api/test/access.test.ts` reads every admin and business address from the source and tries it as each kind of person. A new admin route fails the test until it is given a permission there.
- `e2e/access.mjs` follows one startup, one helper, one sale and one return through all three apps in a browser.

## What is missing

| Asked for | Today | Needs |
|---|---|---|
| Full online order handling | Orders are reported by the store or entered by hand | Paying through Cashvapas, which needs legal advice first |
| Verification documents | Our team records what it checked and when. No documents are kept | Private file storage, and a rule on what we may keep |
| Distance and "near you" | Campus only | Real locations |

In-person orders, payment evidence and QR codes have [an approved design](ORDERS-DESIGN.md). All three apps are built and tested. A trial at a real stall comes next.

Also built since: products, editing a startup's details, a customer list by number, money statements, taking unused funds back out, messages to our team, order search, second-person approval for large manual payments, and a daily bank match. `e2e/platform.mjs` follows them through all three apps.
