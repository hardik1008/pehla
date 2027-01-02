#!/usr/bin/env bash
# Backs up now and then every day, and restores one every month to prove it works. A backup only counts once it has been read back in full.
set -uo pipefail
umask 077
beat() { psql -qc "insert into heartbeats (name) values ('$1') on conflict (name) do update set at = now()"; }
once() {
  local f="/backups/cashvapas-$(date -u +%Y%m%d-%H%M%S).dump"
  pg_dump -Fc -Z6 -f "$f.part" && pg_restore -f /dev/null "$f.part" && mv "$f.part" "$f" || { rm -f "$f.part"; echo "backup failed"; return 1; }
  beat backup || return 1
  find /backups -name 'cashvapas-*.dump' -mtime "+${BACKUP_KEEP_DAYS:-14}" -delete
  echo "saved $f ($(du -h "$f" | cut -f1))"
}
# Puts the newest backup into a database of its own, adds up the books there, and removes it again. The live data isn't touched.
practise() {
  local f db="restore_test" ok
  f=$(ls -1t /backups/cashvapas-*.dump 2>/dev/null | head -1); [ -n "$f" ] || return 1
  dropdb --if-exists "$db" && createdb "$db" || return 1
  ok=$(pg_restore -d "$db" --no-owner --no-privileges --exit-on-error "$f" && psql -d "$db" -Atc "select (select coalesce(sum(amount_paise), 0) from entries) = 0 and (select count(*) from users) > 0 and not exists (
    select 1 from accounts a left join (select account_id, sum(amount_paise) s from entries group by 1) e on e.account_id = a.id
    where a.kind in ('user_pending','user_available','points_pending','points_available','brand_funds') and a.balance_paise <> coalesce(e.s, 0))")
  dropdb --if-exists "$db"
  [ "$ok" = t ] && beat restore && echo "restored $f and the books balance" || { echo "the practice restore of $f failed"; return 1; }
}
due() { [ "$(psql -Atc "select not exists (select 1 from heartbeats where name = '$1' and at > now() - interval '$2')")" = t ]; }
case "${1:-}" in once) once; exit ;; practise) practise; exit ;; esac
last=0
while true; do
  now=$(date +%s)
  if [ $((now - last)) -ge 86400 ] && once; then last=$now; fi
  # The copier next door leaves this file when everything has arrived.
  if [ -n "$(find /backups/.offsite -mmin -30 2>/dev/null)" ]; then beat offsite; fi
  if [ "$last" -gt 0 ] && due restore '30 days'; then practise; fi
  sleep 600 & wait $!
done
