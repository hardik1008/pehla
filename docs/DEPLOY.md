# Putting Cashvapas online

One Linux server runs everything: the shop, the admin app, the API, the database, https certificates and daily backups. Start with 2 CPUs, 4 GB of memory and 40 GB of disk in an Indian region. The build is the heaviest moment. If it runs out of memory, use 8 GB.

## First start
1. Buy a domain. Point `example.com`, `www.example.com` and `admin.example.com` at the server's IPv4 address. Leave out IPv6 (AAAA) records: Docker hides IPv6 visitors' addresses, so they would all share one rate limit.
2. Install [Docker](https://docs.docker.com/engine/install/) and open only ports 22, 80 and 443.
3. Get the code onto the server and run `./deploy/start.sh`. It writes `deploy/.env` with new passwords and stops.
4. **Copy `APP_KEY` into your password manager.** Without it, connected stores can't be read, even from a backup.
5. Fill in the first five lines of `deploy/.env`, then run `./deploy/start.sh` again. It ends with a list of what is still missing before a public launch.
6. Open `https://admin.example.com`, sign in with an address from `ADMIN_EMAILS`, and add a passkey. Add a second one on another device, so a lost phone doesn't lock you out.
7. Add your first campus in **Campuses**.

To see the list again: `docker compose exec api node dist/launch-check.js` (from `deploy/`).

## Updating
Get the new code and run `./deploy/start.sh`. It backs up, updates the database, then replaces each part. Expect a few seconds of interruption. To go back, check out the previous version and run it again. Migrations only add things, so the older version keeps working.

## Backups
A backup is made at every start and every day, and read back in full before it counts. If one is missed, the team gets an alert.

**They are on the same server until you change that.** Set `BACKUP_DIR` to a separate disk, or copy `deploy/backups` elsewhere every day with your host's tools. The files hold people's details, so keep the copies private.

Practise once a month. This never touches the live database:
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

## Watching it
The team is emailed about failed jobs, refused or late withdrawals, undelivered messages, missed backups, server errors and books that don't balance. Set `ALERT_WEBHOOK` to get them in Slack too.

A server that is off can't send email. Add a free outside monitor for `https://example.com/api/readyz` that checks every minute.

## Before strangers arrive
- `launch-check` shows nothing left.
- A lawyer has approved the terms, the privacy page and how you hold money. See [payments](PAYMENTS.md).
- An outside security tester has tried to break it. Our own tests can't replace that.
- You have restored a backup on this server.
- Two people can get into the admin app.

## What was tested
In December 2026, on one machine: building all three images, first start, https, admin sign-in with a passkey, updating, backup, restore, going back to a backup, and recovery after the database was killed. Not tested: a real domain, a real certificate, or a real mail provider.
