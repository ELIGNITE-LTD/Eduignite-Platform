#!/usr/bin/env bash
# Stop the Studio stack and free its memory. Run at the end of the night window (or to cancel everything).
# Keeps the voices cache and the finished videos; removes the demo containers and the scratch volume.
set -euo pipefail

APP="${EDUIGNITE_APP_DIR:-/opt/eduignite/backend}"
DC="docker compose -p eduignite-studio -f docker-compose.studio.yml"

cd "$APP"
# Give a running job a chance to finish its current step cleanly (the worker also wipes its scratch folder).
$DC stop -t 30 >/dev/null 2>&1 || true
$DC rm -f -s -v demo-db demo-backend demo-frontend studio-worker >/dev/null 2>&1 || true
docker volume rm eduignite-studio_studio-scratch >/dev/null 2>&1 || true
echo "ok: studio stack stopped"
