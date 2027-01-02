# Putting Cashvapas online

One Linux server runs everything: the shop, the admin app, the API, the database, https certificates and daily backups. Start with 2 CPUs, 4 GB of memory and 40 GB of disk in an Indian region. The build is the heaviest moment. If it runs out of memory, use 8 GB.

## First start
1. Buy a domain. Point `example.com`, `www.example.com`, `business.example.com` and `admin.example.com` at the server's IPv4 address. Leave out IPv6 (AAAA) records: Docker hides IPv6 visitors' addresses, so they would all share one rate limit.
2. Install [Docker](https://docs.docker.com/engine/install/) and open only ports 22, 80 and 443.
3. Get the code onto the server and run `./deploy/start.sh`. It writes `deploy/.env` with new passwords and stops.
4. **Copy `APP_KEY` and `SECRETS_KEY` into your password manager.** Without them, connected stores and gift card codes can't be read, even from a backup.
5. Leave `APP_ENV=production` for the real site. For a trial server use `staging`: see [environments](ENVIRONMENTS.md). It can't be changed later for the same database. Fill in the next five lines of `deploy/.env`, then run `./deploy/start.sh` again. It ends with a list of what is still missing before a public launch.
6. Open `https://business.example.com`. Founders run their startup there, and old `/studio` links on the shop lead to it.
7. Open `https://admin.example.com`, sign in with an address from `ADMIN_EMAILS`, and add a passkey. Add a second one on another device, so a lost phone doesn't lock you out.
8. Add your first campus in **Campuses**.

To see the list again: `docker compose exec api node dist/launch-check.js` (from `deploy/`).

## Updating
Get the new code and run `./deploy/start.sh`. It backs up, updates the database, then replaces each part. Expect a few seconds of interruption. To go back, check out the previous version and run it again. Migrations only add things, so the older version keeps working.

## Backups
A backup is made at every start and every day, and read back in full before it counts. If one is missed, the team gets an alert.

**They are on the same server until you change that.** To keep encrypted copies somewhere else:
1. Make a storage bucket with another company or in another region, and a key that can use only that bucket.
2. Copy `deploy/offsite.env.example` to `deploy/offsite.env` and fill it in. Put `BACKUP_PASSPHRASE` in your password manager: without it the copies can't be opened.
3. Run `./deploy/start.sh`. New backups are encrypted here, copied within the hour and compared with the originals. Copies are kept for 90 days.

To see the copies, and to bring one back (from `deploy/`):
```sh
docker compose --profile offsite run --rm offsite list
docker compose --profile offsite run --rm offsite fetch cashvapas-20270101-020000.dump
```

Once a month the newest backup is restored into a spare database by itself, and its books are added up. **System** in the admin app shows when each of these last worked, and the team gets an alert if one stops. To restore one yourself, without touching the live database:
```sh
./deploy/restore.sh deploy/backups/<file>.dump
```
It should say `books: balanced`.

### Going back to a backup
Anything after the backup is lost, including which withdrawals were already paid. So:
1. From `deploy/`, stop the site: `docker compose stop proxy web admin api backup`
2. Restore as above and note the new database's name.
3. Swap them. The old one is kept.
```sh
docker compose exec db psql -U cashvapas -d postgres -c 'alter database cashvapas rename to cashvapas_old' -c 'alter database restored_... rename to cashvapas'
```
4. Hold all withdrawals before anything starts:
```sh
docker compose exec db psql -U cashvapas -d cashvapas -c "insert into settings values ('payouts_paused', 'true') on conflict (key) do update set value = excluded.value"
```
5. Run `./deploy/start.sh`.
6. In Razorpay, list payments and payouts made after the backup. Credit missing top-ups in the admin app. For each payout we no longer know about, sort out that person's balance before you press **Resume**, or they can withdraw the same money again.

## Who can do what in the database
Updates run as the owner, `cashvapas`. The app signs in as `cashvapas_app`, which can use the data but can't change tables, drop them, or edit what is already in the books and the activity log. `start.sh` sets this up, also on servers installed before it existed.

## Changing SECRETS_KEY
It locks store secrets and gift card codes. To change it, or to set it for the first time on an older server:
1. In `deploy/.env`, move the old value to `OLD_SECRETS_KEYS` and put a new one in `SECRETS_KEY` (`openssl rand -base64 32`). If it was empty, leave `OLD_SECRETS_KEYS` empty: what `APP_KEY` locked still opens.
2. Run `./deploy/start.sh`, then `docker compose exec api node dist/reseal-run.js`.
3. When it says every secret uses the new key, remove the old one. Keep it with any backups made before today.

## Watching it
The team is emailed about failed jobs, refused or late withdrawals, undelivered messages, missed backups, server errors and books that don't balance. Set `ALERT_WEBHOOK` to get them in Slack too.

A server that is off can't send email. Add a free outside monitor for `https://example.com/api/readyz` that checks every minute, and set `HEARTBEAT_URL` so a watcher also notices when the background work stops.

## Before strangers arrive
- `launch-check` shows nothing left.
- A lawyer has approved the terms, the privacy page and how you hold money. See [payments](PAYMENTS.md).
- An outside security tester has tried to break it. Our own tests can't replace that.
- You have restored a backup on this server.
- Two people can get into the admin app.

## What was tested
In December 2026, on one machine: building all three images, first start, https, admin sign-in with a passkey, updating, backup, restore, going back to a backup, and recovery after the database was killed. Not tested: a real domain, a real certificate, or a real mail provider.

Added in January 2027 and **not yet run in Docker**: the app's own database sign-in, the monthly practice restore and the encrypted copies. The database rights are covered by `apps/api/test/app-role.test.ts`. Try the rest on a spare server first.
