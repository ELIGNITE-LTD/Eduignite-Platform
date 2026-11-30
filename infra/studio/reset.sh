#!/usr/bin/env bash
# Reset the DEMO data (never the live data): wipe, migrate, reseed the fake school and refresh the snapshot.
# Safe to run any time the stack is up; the nightly scheduler runs it before the first job.
set -euo pipefail

APP="${EDUIGNITE_APP_DIR:-/opt/eduignite/backend}"
DC="docker compose -p eduignite-studio -f docker-compose.studio.yml"

cd "$APP"
# The command runs inside demo-backend, which only knows the demo database and refuses unless ENVIRONMENT=demo.
$DC exec -T demo-backend python manage.py reset_demo >/dev/null 2>&1 && echo "ok: demo data reset" || { echo "FAIL: demo reset failed"; exit 1; }
# Housekeeping: remove finished videos older than 7 days.
find "${STUDIO_OUT_DIR:-/opt/eduignite/studio}" -mindepth 1 -maxdepth 1 -mtime +7 -exec rm -rf {} + 2>/dev/null || true
echo "ok: old outputs pruned"
