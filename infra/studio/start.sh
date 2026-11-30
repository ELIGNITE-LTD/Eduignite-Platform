#!/usr/bin/env bash
# Start the Studio stack (demo db/backend/frontend + the studio worker). Meant to run at the start of the
# night window (the scheduler of the Studio app, or cron). Refuses to start when the server is busy or short on disk.
set -euo pipefail

APP="${EDUIGNITE_APP_DIR:-/opt/eduignite/backend}"
MIN_FREE_GB="${STUDIO_MIN_FREE_GB:-8}"
MAX_LOAD="${STUDIO_MAX_LOAD:-3.0}"
MIN_AVAIL_MB="${STUDIO_MIN_AVAILABLE_MB:-3500}"
DC="docker compose -p eduignite-studio -f docker-compose.studio.yml"

cd "$APP"
free_gb=$(df -BG --output=avail "$APP" | tail -1 | tr -dc '0-9')
[ "$free_gb" -ge "$MIN_FREE_GB" ] || { echo "SKIP: only ${free_gb} GB free (need ${MIN_FREE_GB})."; exit 2; }
avail_mb=$(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo)
[ "$avail_mb" -ge "$MIN_AVAIL_MB" ] || { echo "SKIP: only ${avail_mb} MB memory available (need ${MIN_AVAIL_MB})."; exit 2; }
load=$(cut -d' ' -f1 /proc/loadavg)
awk -v l="$load" -v m="$MAX_LOAD" 'BEGIN{exit !(l<=m)}' || { echo "SKIP: server load ${load} is above ${MAX_LOAD}."; exit 2; }

nice -n 19 $DC up -d >/dev/null 2>&1 && echo "ok: studio stack started" || { echo "FAIL: could not start the studio stack"; exit 1; }
