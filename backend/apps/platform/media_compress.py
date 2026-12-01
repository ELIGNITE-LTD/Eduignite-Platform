"""Compress any uploaded video of the app (the file keeps its name and address, so nothing that points to it needs changing).

CEO/CTO only. The work runs on the site's ``media`` queue, one video at a time. The page asks for the state until it is done.
"""

import hashlib
import logging
from pathlib import Path
from urllib.parse import unquote, urlparse

from celery import shared_task
from django.conf import settings
from django.core.cache import cache
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.users.permissions import IsCEOOrCTO

logger = logging.getLogger(__name__)
STATE_TTL = 24 * 3600
ALLOWED = {'.mp4', '.m4v'}


def _resolve(url: str) -> Path | None:
    """The file under MEDIA_ROOT that this address points to, or None. Never anything outside MEDIA_ROOT."""
    path = unquote(urlparse(str(url or '').strip()).path)
    prefix = '/' + settings.MEDIA_URL.strip('/') + '/'
    if prefix not in path:
        return None
    rel = path.split(prefix, 1)[1]
    root = Path(settings.MEDIA_ROOT).resolve()
    target = (root / rel).resolve()
    if root not in target.parents or not target.is_file() or target.suffix.lower() not in ALLOWED:
        return None
    return target


def _key(path: Path) -> str:
    return 'media-compress:' + hashlib.sha1(str(path).encode()).hexdigest()


@shared_task(queue='media', soft_time_limit=3 * 3600 - 60, time_limit=3 * 3600)
def compress_media_task(path_str: str):
    from core import video_compress
    from core.media_lock import one_at_a_time

    path = Path(path_str)
    key = _key(path)
    with one_at_a_time('media-compress') as got:
        if not got:
            cache.set(key, {'state': 'waiting'}, STATE_TTL)
            compress_media_task.apply_async(args=[path_str], queue='media', countdown=120)
            return 'busy'
        cache.set(key, {'state': 'running'}, STATE_TTL)
        try:
            result = video_compress.compress_in_place(path)
            cache.set(key, {
                'state': 'done' if result.replaced else 'skipped', 'before': result.before, 'after': result.after,
                'note': result.note,
            }, STATE_TTL)
        except video_compress.CompressError as exc:
            cache.set(key, {'state': 'failed', 'note': str(exc)}, STATE_TTL)
        except Exception:  # noqa: BLE001
            logger.exception('Compressing %s failed', path)
            cache.set(key, {'state': 'failed', 'note': 'The video could not be compressed.'}, STATE_TTL)


class CompressMediaView(APIView):
    """GET ?url=... : the state. POST {url} : start. CEO/CTO only."""

    permission_classes = [IsAuthenticated, IsCEOOrCTO]

    def get(self, request):
        path = _resolve(request.query_params.get('url', ''))
        if path is None:
            return Response({'state': 'unsupported', 'note': 'Only videos uploaded to EduIgnite (MP4) can be compressed here.'})
        return Response({'size': path.stat().st_size, **(cache.get(_key(path)) or {'state': 'idle'})})

    def post(self, request):
        path = _resolve(request.data.get('url', ''))
        if path is None:
            return Response({'state': 'unsupported', 'detail': 'Only videos uploaded to EduIgnite (MP4) can be compressed here.'}, status=400)
        current = cache.get(_key(path)) or {}
        if current.get('state') in ('waiting', 'running'):
            return Response(current)
        cache.set(_key(path), {'state': 'waiting'}, STATE_TTL)
        compress_media_task.delay(str(path))
        return Response({'state': 'waiting', 'size': path.stat().st_size}, status=202)
