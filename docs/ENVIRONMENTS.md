# Environments, sample data and cleaning up

Pretend data and real data never share a database. Four environments, each with its own database, keys and rules:

| | Development | Testing | Staging | Production |
|---|---|---|---|---|
| For | Your own computer | Automated tests | Trying a release on a server | Real people and money |
| `NODE_ENV` | `development` | `test` | `production` | `production` |
| `APP_ENV` | `development` | `testing` | `staging` | `production` |
| Set by | `apps/api/dev.env` | `vitest.config.ts` | `deploy/.env` on its own server | `deploy/.env` |
| Sample data | `pnpm seed` | Made by each test | Only when you ask for it | Refused |
| Razorpay keys | Test | None | Test | Live only |
| Codes shown on screen | Yes | Yes | No | No |
| Sample shop and `/dev` addresses | Yes | Yes | Yes | No |
| Yellow strip on every page | Yes | Yes | Yes | No |
| Search engines | Blocked | Blocked | Blocked | Allowed |

A server with no `APP_ENV` counts as production, the strictest. Photos and everything else the app saves are in the database, so there is no separate file storage to split.

## What keeps them apart
1. **Settings.** The server stops at start if the keys, addresses or `NODE_ENV` don't fit the environment (`apps/api/src/config.ts`).
2. **A label inside the database.** The first update writes it, and nothing can change it. A server, an update or the sample data stops if the label isn't its own. A database with sample people in it can never be labelled production (`apps/api/src/environment.ts`).
3. **The database itself.** Sample people, startups and campuses carry `sample = true`. Production rejects such a row, whoever sends it (migration 017).
4. **The image.** A production image doesn't contain the sample data script.
5. **Tests.** They refuse any database without "test" in its name, on another computer, or labelled as something else. Browser tests refuse any address that isn't on this computer.

## Staging
Use a second server. Put `APP_ENV=staging`, its own domain and Razorpay **test** keys in its `deploy/.env`, then run `./deploy/start.sh`. To add sample startups, from `deploy/`:
```sh
docker compose run --rm migrate node dist/seed.js
```
Sample people have no inbox, so sign in with your own address. Don't copy production data here.

Not yet run in Docker. The built server, update and sample script were run directly against separate staging and production databases in January 2027.

## Production
Start from an **empty** database. Don't turn a development database into a production one: its orders are in a ledger that can't be edited, and the server refuses it. Real campuses are added in the admin app, and startups by their founders or by the team.

## What sample data exists
| Class | What | Where | Recommended |
|---|---|---|---|
| A. Real | Whatever real people and founders make | Production database | Keep |
| B. Development | 9 startups, 2 campuses, 270 people and about 500 orders. All names are invented and every address ends in `.example`, which nobody can own | `apps/api/src/seed.ts` | Keep. Runs only outside production |
| C. Test fixtures | People, shops and orders made by each test, and a stand-in for Razorpay | `apps/api/test`, `e2e` | Keep. Testing databases only |
| D. Demonstration | The sample shop and the address that makes its orders | `apps/web/app/demo-store`, `apps/api/src/routes/dev.ts` | Keep. Answers "not found" in production |
| E. Written into screens | An "Example order, ₹108 back" with dates, on the shop's home page | `apps/web/app/page.tsx` | Removed. It now explains the steps, without an amount or a date |
| F. Unsure | Deleted accounts: the address is gone, so nobody can tell | Found by the report | A person decides |

Every other list in the screens is a label, a rule or a filter, such as categories. The drawn labels on the home page are artwork.

## Looking before cleaning
```sh
pnpm data-report                    # on your own computer
pnpm data-report --out report.md
docker compose run --rm migrate node dist/sample-data-run.js    # on a server, from deploy/
```
It only reads. It lists each table's sample and other rows, every sample startup with its orders, ledger entries and real customers, what needs a person, and what points at what.

## Cleaning up
**There is no delete.** Orders, payments and ledger entries must stay, nearly every table points at a person or a startup, and the database refuses to remove either once it has history. What you can do is hide samples: startups are suspended and sample people can't sign in. Rows, balances and orders stay exactly as they are. Team members, and anything a real person is linked to, are skipped.

1. Make a backup: `docker compose exec backup bash /backup.sh once`. Try it with `./deploy/restore.sh` and wait for `books: balanced`.
2. Run the report and read it. The founder decides about everything under "Needs a person".
3. See what would happen, then do it:
```sh
... sample-data-run.js hide --reason "Getting ready for launch" --backup <file>
... sample-data-run.js hide --reason "Getting ready for launch" --backup <file> --by <your work email> --yes
```
4. To put it all back: `... sample-data-run.js undo <number> --by <your work email> --yes`. Anything somebody changed since is left alone and counted.

Both are in the activity log. The backup has to be a file this command can see, so on a server mount the backups folder: `docker compose run --rm -v ./backups:/backups:ro migrate node dist/sample-data-run.js hide ... --backup /backups/<file>`. If something goes wrong anyway, follow "Going back to a backup" in [putting it online](DEPLOY.md).
