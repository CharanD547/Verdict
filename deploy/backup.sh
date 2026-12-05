#!/usr/bin/env bash
# Nightly PostgreSQL backup to object storage. Run from the repo root on the host, e.g. crontab:
#   15 3 * * * cd /opt/verdict && deploy/backup.sh >> /var/log/verdict-backup.log 2>&1
set -euo pipefail
COMPOSE=(docker compose -f deploy/compose.prod.yml --env-file deploy/.env)
"${COMPOSE[@]}" exec -T postgres sh -c 'pg_dump --no-owner --format=plain -U "$POSTGRES_USER" "$POSTGRES_DB"' \
  | gzip -9 \
  | "${COMPOSE[@]}" run --rm -T --no-deps api python tools/upload_backup.py --keep-days 14
