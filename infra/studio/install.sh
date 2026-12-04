#!/usr/bin/env bash
# One-time (and idempotent) install of the Studio stack on the server. Builds images only; starts nothing.
# Run as the deploy user from anywhere:  bash infra/studio/install.sh
# Prints short status lines only (the repository is public, so logs may be public).
set -euo pipefail

APP="${EDUIGNITE_APP_DIR:-/opt/eduignite/backend}"
OUT="${STUDIO_OUT_DIR:-/opt/eduignite/studio}"
NEED_GB="${STUDIO_INSTALL_MIN_FREE_GB:-15}"
DC="docker compose -p eduignite-studio -f docker-compose.studio.yml"

cd "$APP"
[ -f .env ] || { echo "FAIL: $APP/.env missing (the live stack must be installed first)."; exit 1; }

free_gb=$(df -BG --output=avail "$APP" | tail -1 | tr -dc '0-9')
[ "$free_gb" -ge "$NEED_GB" ] || { echo "FAIL: only ${free_gb} GB free, ${NEED_GB} GB needed to build the studio images."; exit 1; }

mkdir -p "$OUT" && chmod 755 "$OUT"
echo "ok: output folder $OUT"

# The studio image is built FROM the live backend image, so that must exist.
docker image inspect eduignite-backend:current >/dev/null 2>&1 || { echo "FAIL: image eduignite-backend:current not found (deploy the backend first)."; exit 1; }

# Build at the lowest priority so a build never slows the live site.
LOG=/tmp/studio-build.log
nice -n 19 ionice -c 3 $DC --progress plain build >"$LOG" 2>&1 && echo "ok: images built" || {
  echo "FAIL: image build failed. Last lines of the build log (no secrets are printed by a build):"
  tail -n 40 "$LOG" | cut -c1-220
  exit 1
}

# Pre-fetch the voices once (needs outbound access; the worker container has it).
$DC run --rm --no-deps -T studio-worker python - <<'PY' >/dev/null 2>&1 && echo "ok: voices cached" || echo "warn: voices not cached yet (they download on the first job)"
from pathlib import Path
from studio_engine.voice import ensure_model
for name in ("en_US-lessac-high", "fr_FR-siwis-medium"):
    ensure_model(name, Path("/var/cache/studio/models"))
PY
# A stack that is already running keeps the OLD image until its containers are recreated, so a new tutorial catalogue would fail with
# "Unknown tutorial topic". Recreate it now, but never under a video that is being produced.
if [ -n "$($DC ps -q studio-worker 2>/dev/null)" ]; then
  busy=$(docker compose -f docker-compose.prod.yml exec -T web python manage.py shell -c "from apps.studio.models import VideoJob, RUNNING_STATUSES; print(VideoJob.objects.filter(status__in=RUNNING_STATUSES).count())" 2>/dev/null | tail -1 | tr -dc '0-9')
  if [ "${busy:-1}" = "0" ]; then
    nice -n 19 $DC up -d >/dev/null 2>&1 && echo "ok: running studio stack recreated on the new image" || echo "warn: could not recreate the running studio stack; run stop then start"
  else
    echo "warn: a video is being produced (or the check failed): the running stack keeps its old image until it is stopped and started again"
  fi
fi
echo "done: studio installed (not started). Start it with infra/studio/start.sh inside the night window."
