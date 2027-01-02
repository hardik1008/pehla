#!/usr/bin/env bash
# First start and every update. Builds, updates the database, then replaces the running version.
set -euo pipefail
cd "$(dirname "$0")"
if [ ! -f .env ]; then
  umask 077; sed -e "s|^DB_PASSWORD=.*|DB_PASSWORD=$(openssl rand -hex 24)|" -e "s|^APP_DB_PASSWORD=.*|APP_DB_PASSWORD=$(openssl rand -hex 24)|" -e "s|^SECRETS_KEY=.*|SECRETS_KEY=$(openssl rand -base64 32)|" -e "s|^APP_KEY=.*|APP_KEY=$(openssl rand -base64 32)|" -e "s|^INTERNAL_KEY=.*|INTERNAL_KEY=$(openssl rand -hex 24)|" .env.example > .env
  echo "Made deploy/.env with new passwords. Fill in the rest, then run this again. Keep copies of APP_KEY and SECRETS_KEY somewhere safe: without them, connected stores can't be read."; exit
fi
# Installed before the app had a database sign-in of its own.
grep -q '^APP_DB_PASSWORD=.' .env || printf '\n# The app’s own database sign-in\nAPP_DB_PASSWORD=%s\n' "$(openssl rand -hex 24)" >> .env
grep -q '^TLS=internal' .env && echo "tls internal" > caddy/tls.caddy || rm -f caddy/tls.caddy
mkdir -p backups
docker compose build
# Take a backup before the database changes, if there is one already.
if docker compose ps --status running -q backup | grep -q .; then docker compose exec -T backup bash /backup.sh once; fi
docker compose up -d --remove-orphans --wait --wait-timeout 180 db api web admin proxy backup
if [ -f offsite.env ]; then docker compose --profile offsite up -d offsite; fi
docker compose exec -T api node dist/launch-check.js || true
