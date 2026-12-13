#!/bin/sh
# Nightly Postgres backups.
#   backup.sh schedule   run forever, one backup a day at $BACKUP_TIME ($TZ)
#   backup.sh now        take one backup immediately
# Dumps go to /backups (a volume) and, when BACKUP_S3_BUCKET is set, are also
# copied to that S3-compatible bucket: the "second location".
set -eu

: "${PGHOST:?}" "${PGUSER:?}" "${PGDATABASE:?}"
BACKUP_DIR=${BACKUP_DIR:-/backups}
BACKUP_TIME=${BACKUP_TIME:-03:00}
BACKUP_KEEP_DAYS=${BACKUP_KEEP_DAYS:-14}

log() { echo "$(date '+%Y-%m-%d %H:%M:%S %Z') $*"; }

take_backup() {
  mkdir -p "$BACKUP_DIR"
  file="$BACKUP_DIR/${PGDATABASE}-$(date +%Y%m%d-%H%M%S).dump"
  log "backing up $PGDATABASE to $file"
  pg_dump --format=custom --compress=9 --no-owner --file="$file.partial"
  mv "$file.partial" "$file"
  log "done ($(du -h "$file" | cut -f1))"

  if [ -n "${BACKUP_S3_BUCKET:-}" ]; then
    endpoint=""
    [ -n "${BACKUP_S3_ENDPOINT:-}" ] && endpoint="--endpoint-url $BACKUP_S3_ENDPOINT"
    # shellcheck disable=SC2086
    AWS_ACCESS_KEY_ID="$BACKUP_S3_ACCESS_KEY" AWS_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET_KEY" \
      AWS_DEFAULT_REGION="${BACKUP_S3_REGION:-eu-central-1}" \
      aws $endpoint s3 cp --only-show-errors "$file" "s3://$BACKUP_S3_BUCKET/postgres/$(basename "$file")"
    log "copied to s3://$BACKUP_S3_BUCKET/postgres/"
  fi

  find "$BACKUP_DIR" -name "${PGDATABASE}-*.dump" -mtime +"$BACKUP_KEEP_DAYS" -print -delete
}

case "${1:-schedule}" in
  now)
    take_backup
    ;;
  schedule)
    log "scheduled daily at $BACKUP_TIME, keeping $BACKUP_KEEP_DAYS days locally"
    last=""
    while true; do
      today=$(date +%Y-%m-%d)
      if [ "$(date +%H:%M)" = "$BACKUP_TIME" ] && [ "$last" != "$today" ]; then
        take_backup || log "BACKUP FAILED"
        last=$today
      fi
      sleep 30
    done
    ;;
  *)
    echo "usage: backup.sh [schedule|now]" >&2
    exit 2
    ;;
esac
