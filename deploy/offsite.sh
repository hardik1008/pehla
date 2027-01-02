#!/bin/sh
# Copies backups to storage somewhere else. They are locked here first, so whoever runs that storage can't read them or their names.
set -u
: "${BACKUP_PASSPHRASE:?set BACKUP_PASSPHRASE}" "${OFFSITE_PATH:?set OFFSITE_PATH}"
export RCLONE_CONFIG_OFFSITE_TYPE=crypt RCLONE_CONFIG_OFFSITE_REMOTE="store:$OFFSITE_PATH"
RCLONE_CONFIG_OFFSITE_PASSWORD=$(printf %s "$BACKUP_PASSPHRASE" | rclone obscure -) || exit 1; export RCLONE_CONFIG_OFFSITE_PASSWORD
send() {
  rclone copy /backups offsite: --include 'cashvapas-*.dump' --immutable --max-age 3d &&
  rclone cryptcheck /backups offsite: --include 'cashvapas-*.dump' --max-age 3d --one-way &&
  rclone delete offsite: --min-age "${OFFSITE_KEEP_DAYS:-90}d" && touch /backups/.offsite && echo "copied"
}
case "${1:-}" in
  once) send; exit ;;
  list) rclone lsl offsite:; exit ;;
  fetch) rclone copyto "offsite:${2:?which file?}" "/backups/$2"; exit ;;
esac
while true; do if send; then sleep 3600; else echo "copy failed, trying again in 10 minutes"; sleep 600; fi & wait $!; done
