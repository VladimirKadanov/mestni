# Major version must be >= the database's (postgis/postgis:17-*).
FROM postgres:17-alpine
RUN apk add --no-cache aws-cli tzdata
COPY backup.sh restore.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/restore.sh
# Unhealthy while the most recent backup failed.
HEALTHCHECK --interval=5m --timeout=10s CMD test ! -f /backups/FAILED
ENTRYPOINT ["backup.sh"]
CMD ["schedule"]
