#!/bin/sh
# Restore a dump made by backup.sh into the database. DESTRUCTIVE: replaces
# the current contents. Stop the api service first.
#   docker compose run --rm --entrypoint restore.sh backup /backups/mestni-20261213-030000.dump
set -eu
file=${1:?usage: restore.sh /backups/<file>.dump}
: "${PGHOST:?}" "${PGUSER:?}" "${PGDATABASE:?}"
echo "Restoring $file into $PGDATABASE on $PGHOST (existing objects are dropped)"
pg_restore --clean --if-exists --no-owner --single-transaction --dbname="$PGDATABASE" "$file"
echo "restore finished"
