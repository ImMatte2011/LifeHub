#!/bin/sh
set -eu
umask 077
mkdir -p /backups
while true; do
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  file="/backups/lifehub-${stamp}.dump"
  temp="${file}.partial"
  uploads="/backups/lifehub-${stamp}-uploads.tar.gz"
  uploads_temp="${uploads}.partial"
  if pg_dump --format=custom --no-owner --file "$temp" && pg_restore --list "$temp" >/dev/null \
     && tar czf "$uploads_temp" -C /data . && tar -tzf "$uploads_temp" >/dev/null; then
    mv "$temp" "$file"
    mv "$uploads_temp" "$uploads"
    interval_hours="$(psql -Atqc "SELECT value->>'interval_hours' FROM core.settings WHERE key='backup_schedule'" 2>/dev/null || true)"
    retention_days="$(psql -Atqc "SELECT value->>'retention_days' FROM core.settings WHERE key='backup_schedule'" 2>/dev/null || true)"
    case "$interval_hours" in ''|*[!0-9]*) interval_hours=24;; esac
    case "$retention_days" in ''|*[!0-9]*) retention_days="${BACKUP_RETENTION_DAYS:-14}";; esac
    find /backups -type f \( -name 'lifehub-*.dump' -o -name 'lifehub-*-uploads.tar.gz' \) -mtime "+$retention_days" -delete
    psql -v ON_ERROR_STOP=1 -c "INSERT INTO core.settings(key,value,description) VALUES ('backup_last_success', jsonb_build_object('at',now(),'database_file','$(basename "$file")','uploads_file','$(basename "$uploads")'),'Last verified automatic backup') ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=now()" >/dev/null
    echo "Verified database and uploads backups: $file, $uploads"
  else
    rm -f "$temp" "$uploads_temp"
    echo "Backup failed: $file" >&2
  fi
  interval_hours="$(psql -Atqc "SELECT value->>'interval_hours' FROM core.settings WHERE key='backup_schedule'" 2>/dev/null || true)"
  case "$interval_hours" in ''|*[!0-9]*) interval_hours="$(( ${BACKUP_INTERVAL_SECONDS:-86400} / 3600 ))";; esac
  if [ "$interval_hours" -lt 1 ]; then interval_hours=1; fi
  sleep "$((interval_hours * 3600))"
done
