#!/usr/bin/env bash
# Puts a backup into a new, separate database and checks its books. It never touches the live one.
#   ./deploy/restore.sh deploy/backups/cashvapas-20270101-020000.dump
set -euo pipefail
file=$(realpath "${1:?which backup file?}"); cd "$(dirname "$0")"
name="restored_$(date -u +%Y%m%d%H%M%S)"; run() { docker compose exec -T db "$@"; }
run createdb -U cashvapas "$name"
run pg_restore -U cashvapas -d "$name" --no-owner --no-privileges --exit-on-error < "$file"
run psql -U cashvapas -d "$name" -At <<'SQL'
select 'people: ' || count(*) from users;
select 'orders: ' || count(*) from conversions;
select case when (select coalesce(sum(amount_paise), 0) from entries) = 0 and not exists (
  select 1 from accounts a left join (select account_id, sum(amount_paise) s from entries group by 1) e on e.account_id = a.id
  where a.kind in ('user_pending','user_available','points_pending','points_available','brand_funds') and a.balance_paise <> coalesce(e.s, 0)) then 'books: balanced' else 'books: DO NOT BALANCE' end;
SQL
echo "Restored into the database \"$name\". To use it, follow \"Going back to a backup\" in docs/DEPLOY.md."
