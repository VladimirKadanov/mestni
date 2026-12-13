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

# Every step checks its own result: this function is called on the left of
# `||` below, which switches `set -e` off inside it.
take_backup() {
  mkdir -p "$BACKUP_DIR" || return 1
  file="$BACKUP_DIR/${PGDATABASE}-$(date +%Y%m%d-%H%M%S).dump"
  log "backing up $PGDATABASE to $file"
  if ! pg_dump --format=custom --compress=9 --no-owner --file="$file.partial"; then
    rm -f "$file.partial"
    log "pg_dump failed"
    return 1
  fi
  # A dump that pg_restore can't read is not a backup.
  if ! pg_restore --list "$file.partial" > /dev/null; then
    rm -f "$file.partial"
    log "dump is unreadable"
    return 1
  fi
  mv "$file.partial" "$file" || return 1
  log "done ($(du -h "$file" | cut -f1))"

  if [ -n "${BACKUP_S3_BUCKET:-}" ]; then
    endpoint=""
    [ -n "${BACKUP_S3_ENDPOINT:-}" ] && endpoint="--endpoint-url $BACKUP_S3_ENDPOINT"
    # shellcheck disable=SC2086
    if ! AWS_ACCESS_KEY_ID="$BACKUP_S3_ACCESS_KEY" AWS_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET_KEY" \
      AWS_DEFAULT_REGION="${BACKUP_S3_REGION:-eu-central-1}" \
      aws $endpoint s3 cp --only-show-errors "$file" "s3://$BACKUP_S3_BUCKET/postgres/$(basename "$file")"; then
      log "off-site copy failed"
      return 1
    fi
    log "copied to s3://$BACKUP_S3_BUCKET/postgres/"
  fi

  find "$BACKUP_DIR" -name "${PGDATABASE}-*.dump" -mtime +"$BACKUP_KEEP_DAYS" -print -delete
}

# $BACKUP_DIR/FAILED exists while the last backup failed; the container's
# health check (and any monitoring) watches it.
run_backup() {
  if take_backup; then
    rm -f "$BACKUP_DIR/FAILED"
    date '+%Y-%m-%dT%H:%M:%S%z' > "$BACKUP_DIR/last-success"
  else
    date '+%Y-%m-%dT%H:%M:%S%z' > "$BACKUP_DIR/FAILED"
    log "BACKUP FAILED"
    return 1
  fi
}

case "${1:-schedule}" in
  now)
    run_backup
    ;;
  schedule)
    log "scheduled daily at $BACKUP_TIME, keeping $BACKUP_KEEP_DAYS days locally"
    last=""
    while true; do
      today=$(date +%Y-%m-%d)
      if [ "$(date +%H:%M)" = "$BACKUP_TIME" ] && [ "$last" != "$today" ]; then
        run_backup || true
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
