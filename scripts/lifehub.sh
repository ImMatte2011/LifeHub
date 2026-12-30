#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
COMPOSE=(docker compose)
BACKUP_DIR="${LIFEHUB_BACKUP_DIR:-$ROOT/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"

usage() {
  cat <<'EOF'
LifeHub for Raspberry Pi / Linux

Usage: ./scripts/lifehub.sh <install|update|backup|status|restore> [backup.dump]

  install   Prepare configuration, create a first backup if data exists, and start LifeHub
  update    Back up database and uploads, fast-forward the current branch, rebuild and start
  backup    Create and verify a database and uploads backup
  status    Show container status and health endpoints
  restore   Restore a database dump (destructive to current database contents)
EOF
}

require_runtime() {
  command -v docker >/dev/null 2>&1 || { echo "Docker is required. Install Docker Engine and its Compose plugin first." >&2; exit 1; }
  docker compose version >/dev/null
  docker info >/dev/null 2>&1 || { echo "Docker is installed but unavailable to this user. Check the Docker service and permissions." >&2; exit 1; }
}

check_secrets() {
  if [[ ! -f .env ]]; then
    cp .env.example .env
    chmod 600 .env
    echo "Created .env. Set unique POSTGRES_PASSWORD, SECRET_KEY, and ADMIN_PASSWORD, then run install again."
    exit 0
  fi
  for key in POSTGRES_PASSWORD SECRET_KEY ADMIN_PASSWORD; do
    local value
    value="$(sed -n "s/^${key}=//p" .env | tail -n 1 | tr -d '\r')"
    if [[ -z "$value" || "$value" == replace_* || "$value" == *change_me* ]]; then
      echo "Set a unique value for ${key} in .env before continuing." >&2
      exit 1
    fi
  done
}

compose_up() {
  "${COMPOSE[@]}" up -d --build --remove-orphans
  echo "Waiting for backend and frontend health..."
  local i
  for i in $(seq 1 60); do
    local backend frontend
    backend="$(docker inspect --format '{{.State.Health.Status}}' "$("${COMPOSE[@]}" ps -q backend)" 2>/dev/null || true)"
    frontend="$(docker inspect --format '{{.State.Health.Status}}' "$("${COMPOSE[@]}" ps -q frontend)" 2>/dev/null || true)"
    if [[ "$backend" == healthy && ( "$frontend" == healthy || "$frontend" == "" ) ]]; then
      "${COMPOSE[@]}" ps
      echo "LifeHub is ready at http://localhost:${FRONTEND_PORT:-3000}"
      return 0
    fi
    sleep 3
  done
  "${COMPOSE[@]}" ps
  echo "Services did not become healthy in time. Inspect with: docker compose logs --tail=100" >&2
  return 1
}

backup() {
  mkdir -p "$BACKUP_DIR"
  local stamp db_tmp db_file uploads_tmp uploads_file manifest attachment_count retention_setting
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  db_tmp="$BACKUP_DIR/lifehub-${stamp}.dump.partial"
  db_file="$BACKUP_DIR/lifehub-${stamp}.dump"
  uploads_tmp="$BACKUP_DIR/lifehub-${stamp}-uploads.tar.gz.partial"
  uploads_file="$BACKUP_DIR/lifehub-${stamp}-uploads.tar.gz"
  manifest="$(mktemp)"
  local db_service db_user db_name volume_name
  db_service="$("${COMPOSE[@]}" ps -q db)"
  [[ -n "$db_service" ]] || { echo "Database container is not running. Start LifeHub before taking a backup." >&2; exit 1; }
  db_user="$(docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$db_service" | sed -n 's/^POSTGRES_USER=//p' | head -n 1)"
  db_name="$(docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$db_service" | sed -n 's/^POSTGRES_DB=//p' | head -n 1)"
  volume_name="$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/data/files"}}{{.Name}}{{end}}{{end}}' "$("${COMPOSE[@]}" ps -q backend)")"
  [[ -n "$db_user" && -n "$db_name" && -n "$volume_name" ]] || { echo "Could not identify database or uploads volume." >&2; exit 1; }
  docker exec "$db_service" sh -lc "pg_dump --format=custom --no-owner --username='$db_user' --dbname='$db_name'" > "$db_tmp"
  docker exec -i "$db_service" sh -lc "pg_restore --list" < "$db_tmp" >/dev/null
  mv "$db_tmp" "$db_file"
  docker exec -i "$db_service" psql --username "$db_user" --dbname "$db_name" --set ON_ERROR_STOP=1 --tuples-only --no-align < scripts/backup-files.sql > "$manifest"
  attachment_count="$(wc -l < "$manifest" | tr -d ' ')"
  if [[ -s "$manifest" ]]; then
    docker run --rm -v "${volume_name}:/data:ro" -v "${manifest}:/files.txt:ro" alpine:3.20 sh -c 'tar czf - -C /data -T /files.txt' > "$uploads_tmp"
  else
    docker run --rm -v "${volume_name}:/data:ro" alpine:3.20 sh -c 'mkdir -p /tmp/lifehub-empty && : > /tmp/lifehub-empty/.lifehub-empty && tar czf - -C /tmp/lifehub-empty .' > "$uploads_tmp"
  fi
  tar -tzf "$uploads_tmp" >/dev/null
  mv "$uploads_tmp" "$uploads_file"
  retention_setting="$(docker exec "$db_service" psql --username "$db_user" --dbname "$db_name" --tuples-only --no-align --command "SELECT value->>'retention_days' FROM core.settings WHERE key='backup_schedule'")"
  case "$retention_setting" in ''|*[!0-9]*) retention_setting="$RETENTION_DAYS";; esac
  find "$BACKUP_DIR" -type f \( -name 'lifehub-*.dump' -o -name 'lifehub-*-uploads.tar.gz' \) -mtime "+$retention_setting" -delete
  rm -f "$manifest"
  echo "Verified backups created:"
  echo "  $db_file"
  echo "  $uploads_file ($attachment_count attachments)"
}

restore() {
  local dump="${1:-}"
  [[ -n "$dump" && -f "$dump" ]] || { echo "Pass a valid database dump path." >&2; exit 2; }
  echo "This replaces the current database contents. A fresh backup will be made first."
  backup
  docker compose exec -T db pg_restore --list < "$dump" >/dev/null
  docker compose stop backend
  # pg_restore runs inside the db container, so its version always matches the server.
  # A single transaction leaves the current data untouched if anything fails.
  if ! docker compose exec -T db sh -c 'pg_restore --clean --if-exists --no-owner --single-transaction -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$dump"; then
    docker compose start backend
    echo "Restore failed: the database was not changed." >&2
    exit 1
  fi
  docker compose start backend
  docker compose up -d
  echo "Database restore completed. Upload files can be restored separately from the matching uploads archive."
}

command="${1:-help}"
case "$command" in
  install)
    require_runtime
    check_secrets
    if "${COMPOSE[@]}" ps -q db | grep -q .; then backup; fi
    compose_up
    ;;
  update)
    require_runtime
    check_secrets
    if ! git diff --quiet || ! git diff --cached --quiet || [[ -n "$(git ls-files --others --exclude-standard)" ]]; then
      echo "The project has local changes. Commit or save them before updating; they were not altered." >&2
      exit 1
    fi
    backup
    git pull --ff-only
    compose_up
    ;;
  backup)
    require_runtime
    backup
    ;;
  status)
    require_runtime
    "${COMPOSE[@]}" ps
    curl -fsS "http://localhost:${BACKEND_PORT:-8000}/api/health" || true
    ;;
  restore)
    require_runtime
    check_secrets
    restore "${2:-}"
    ;;
  help|-h|--help)
    usage
    ;;
  *) usage >&2; exit 2 ;;
esac
