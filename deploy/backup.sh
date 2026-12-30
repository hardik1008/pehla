#!/usr/bin/env bash
# Backs up now and then every day. A backup only counts once it has been read back in full.
set -uo pipefail
umask 077
once() {
  local f="/backups/cashvapas-$(date -u +%Y%m%d-%H%M%S).dump"
  pg_dump -Fc -Z6 -f "$f.part" && pg_restore -f /dev/null "$f.part" && mv "$f.part" "$f" || { rm -f "$f.part"; echo "backup failed"; return 1; }
  psql -qc "insert into heartbeats (name) values ('backup') on conflict (name) do update set at = now()" || return 1
  find /backups -name 'cashvapas-*.dump' -mtime "+${BACKUP_KEEP_DAYS:-14}" -delete
  echo "saved $f ($(du -h "$f" | cut -f1))"
}
[ "${1:-}" = once ] && { once; exit; }
while true; do if once; then sleep 86400; else sleep 600; fi & wait $!; done
