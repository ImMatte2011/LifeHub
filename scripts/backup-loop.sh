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
  manifest="$(mktemp)"
  if psql -v ON_ERROR_STOP=1 -At -f /usr/local/bin/lifehub-backup-files.sql > "$manifest" \
     && pg_dump --format=custom --no-owner --file "$temp" && pg_restore --list "$temp" >/dev/null \
     && { if [ -s "$manifest" ]; then tar czf "$uploads_temp" -C /data -T "$manifest"; else mkdir -p /tmp/lifehub-empty && : > /tmp/lifehub-empty/.lifehub-empty && tar czf "$uploads_temp" -C /tmp/lifehub-empty .; fi; } \
     && tar -tzf "$uploads_temp" >/dev/null; then
    mv "$temp" "$file"
    mv "$uploads_temp" "$uploads"
    attachment_count="$(wc -l < "$manifest" | tr -d ' ')"
    interval_hours="$(psql -Atqc "SELECT value->>'interval_hours' FROM core.settings WHERE key='backup_schedule'" 2>/dev/null || true)"
    retention_days="$(psql -Atqc "SELECT value->>'retention_days' FROM core.settings WHERE key='backup_schedule'" 2>/dev/null || true)"
    case "$interval_hours" in ''|*[!0-9]*) interval_hours=24;; esac
    case "$retention_days" in ''|*[!0-9]*) retention_days="${BACKUP_RETENTION_DAYS:-14}";; esac
    find /backups -type f \( -name 'lifehub-*.dump' -o -name 'lifehub-*-uploads.tar.gz' \) -mtime "+$retention_days" -delete
    psql -v ON_ERROR_STOP=1 -c "INSERT INTO core.settings(key,value,description) VALUES ('backup_last_success', jsonb_build_object('at',now(),'database_file','$(basename "$file")','uploads_file','$(basename "$uploads")','attachment_count',$attachment_count),'Last verified automatic backup') ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=now()" >/dev/null
    echo "Verified database backup and selected attachments ($attachment_count files): $file, $uploads"
  else
    rm -f "$temp" "$uploads_temp"
    echo "Backup failed: $file" >&2
  fi
  rm -f "$manifest"
  interval_hours="$(psql -Atqc "SELECT value->>'interval_hours' FROM core.settings WHERE key='backup_schedule'" 2>/dev/null || true)"
  case "$interval_hours" in ''|*[!0-9]*) interval_hours="$(( ${BACKUP_INTERVAL_SECONDS:-86400} / 3600 ))";; esac
  if [ "$interval_hours" -lt 1 ]; then interval_hours=1; fi
  sleep "$((interval_hours * 3600))"
done
