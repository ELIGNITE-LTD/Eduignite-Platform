"""Studio services: planning, the night runner, the engine call and cleanup.

Rules enforced here: nothing runs outside the night window, never more than one job at a time, a job running for
more than 6 hours is failed, and finished jobs are completely removed (files and rows) after 7 days.
"""

import datetime
import logging
import shutil
from pathlib import Path

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from .models import (
    FORMATS, RUNNING_STATUSES, JobStatus, Kind, Source, StudioSettings, TopicStatus, TutorialTopic, VideoJob,
)

logger = logging.getLogger(__name__)

COMMERCIAL_EVERY_DAYS = 4
STUCK_AFTER = datetime.timedelta(hours=6)
#: A topic produced within this many days is not picked again by the daily planner.
RECENT_DAYS = 14
COMMERCIAL_RECENT_DAYS = 10
ENGINE_MISSING = 'Video engine is not installed on this server'


def min_free_bytes():
    return int(getattr(settings, 'STUDIO_MIN_FREE_GB', 15)) * 1024 ** 3


def studio_root() -> Path:
    return Path(settings.STUDIO_ROOT)


def job_dir(job_id) -> Path:
    return studio_root() / str(job_id)


def free_disk_bytes() -> int:
    root = studio_root()
    root.mkdir(parents=True, exist_ok=True)
    return shutil.disk_usage(root).free


def in_night_window(now=None, cfg=None) -> bool:
    """True inside the (UTC) night window; handles a window that wraps midnight (22 to 4)."""
    cfg = cfg or StudioSettings.load()
    hour = (now or timezone.now()).astimezone(datetime.timezone.utc).hour
    start, end = cfg.night_start_hour, cfg.night_end_hour
    if start == end:
        return False
    if start < end:
        return start <= hour < end
    return hour >= start or hour < end


def remove_job_files(job_id):
    shutil.rmtree(job_dir(job_id), ignore_errors=True)


# ---------------------------------------------------------------------------
# Planning
# ---------------------------------------------------------------------------

def plan_daily(now=None):
    """Create at most ONE automatic job per (UTC) day. Returns the job or None."""
    now = now or timezone.now()
    cfg = StudioSettings.load()
    if not cfg.daily_enabled:
        return None
    today = now.astimezone(datetime.timezone.utc).date()
    start = datetime.datetime.combine(today, datetime.time.min, tzinfo=datetime.timezone.utc)
    if VideoJob.objects.filter(source=Source.AUTO, created_at__gte=start,
                               created_at__lt=start + datetime.timedelta(days=1)).exists():
        return None
    # With dozens of tutorials the commercials would never come up: one commercial in every few automatic videos.
    recent_auto = VideoJob.objects.filter(source=Source.AUTO, created_at__gte=now - datetime.timedelta(days=COMMERCIAL_EVERY_DAYS))
    last_auto = VideoJob.objects.filter(source=Source.AUTO, created_at__lt=now).order_by('-created_at').first()
    want_commercial = last_auto is not None and not recent_auto.filter(kind=Kind.COMMERCIAL).exists()
    # alternate the language too, so both languages come up in any fortnight whatever the size of the catalogue
    want_language = cfg.default_language if last_auto is None else ('fr' if str(last_auto.language) == 'en' else 'en')
    candidate = None
    other = 'fr' if cfg.default_language == 'en' else 'en'
    for topic in TutorialTopic.objects.filter(status=TopicStatus.READY).order_by('order', 'slug'):
        commercial = topic.slug.startswith('commercial-')
        window = now - datetime.timedelta(days=COMMERCIAL_RECENT_DAYS if commercial else RECENT_DAYS)
        for rank, language in enumerate((cfg.default_language, other)):
            last = (VideoJob.objects.filter(topic=topic, language=language)
                    .exclude(status__in=(JobStatus.FAILED, JobStatus.CANCELLED))
                    .order_by('-created_at').values_list('created_at', flat=True).first())
            if last is not None and last >= window:
                continue
            # Never-produced first; then the one produced longest ago. Tutorials before commercials, the default
            # language before the other one, so the same video is never made twice in a row.
            key = (last is not None, last or now, commercial != want_commercial, language != want_language, rank, topic.order)
            if candidate is None or key < candidate[0]:
                candidate = (key, topic, language, commercial)
    if candidate is None:
        return None
    _, topic, language, commercial = candidate
    return VideoJob.objects.create(
        kind=Kind.COMMERCIAL if commercial else Kind.TUTORIAL, topic=topic, level=topic.level, language=language,
        formats=list(FORMATS), source=Source.AUTO, stage='Waiting for the night window')


# ---------------------------------------------------------------------------
# Running
# ---------------------------------------------------------------------------

def fail_stuck_jobs(now=None) -> int:
    now = now or timezone.now()
    n = 0
    for job in VideoJob.objects.filter(status__in=RUNNING_STATUSES, started_at__lt=now - STUCK_AFTER):
        _finish(job, JobStatus.FAILED, now, error='The job ran for more than 6 hours and was stopped.')
        n += 1
    return n


def _finish(job, status, now, error=''):
    job.status = status
    job.error = error[:2000]
    job.set_finished(now)
    job.save(update_fields=['status', 'error', 'finished_at', 'expires_at'])
    if status != JobStatus.READY:
        remove_job_files(job.id)


def _stage_status(percent):
    if percent < 20:
        return JobStatus.STUDYING
    if percent < 70:
        return JobStatus.RECORDING
    return JobStatus.EDITING


def run_next(now=None):
    """Start the oldest queued job when allowed. Returns a short outcome string."""
    now = now or timezone.now()
    fail_stuck_jobs(now)
    cfg = StudioSettings.load()
    night = in_night_window(now, cfg)
    if not night and not VideoJob.objects.filter(status=JobStatus.QUEUED, run_now=True).exists():
        return 'outside-window'
    if free_disk_bytes() < min_free_bytes():
        logger.warning('Studio: not enough free disk, job not started')
        return 'low-disk'
    with transaction.atomic():
        # Locking the settings row serialises runners: only one can pick a job at a time.
        StudioSettings.objects.select_for_update().get(pk=cfg.pk)
        if VideoJob.objects.filter(status__in=RUNNING_STATUSES).exists():
            return 'busy'
        queued = VideoJob.objects.filter(status=JobStatus.QUEUED)
        if not night:  # only an explicit "run now" job may start in the daytime
            queued = queued.filter(run_now=True)
        job = queued.order_by('created_at').first()
        if job is None:
            return 'idle'
        job.status = JobStatus.STUDYING
        job.progress = 0
        job.stage = 'Starting'
        job.started_at = now
        job.save(update_fields=['status', 'progress', 'stage', 'started_at'])
    execute_job(job)
    return 'ran'


def execute_job(job):
    workdir = job_dir(job.id)
    workdir.mkdir(parents=True, exist_ok=True)
    try:
        from studio_engine import run_job  # the other half of the contract
    except Exception:  # ImportError, or a broken install
        _finish(job, JobStatus.FAILED, timezone.now(), error=ENGINE_MISSING)
        return

    def progress(percent, stage):
        percent = max(0, min(100, int(percent)))
        VideoJob.objects.filter(pk=job.pk, status__in=RUNNING_STATUSES).update(
            progress=percent, stage=str(stage)[:200], status=_stage_status(percent))

    spec = {
        'job_id': str(job.id), 'kind': job.kind, 'topic_slug': job.topic.slug, 'level': job.level,
        'language': job.language, 'formats': list(job.formats),
    }
    brief = job.brief or {}
    if brief.get('chapters'):
        spec['chapters'] = [c['id'] if isinstance(c, dict) else c for c in brief['chapters']]
    if brief.get('target_seconds'):
        spec['target_seconds'] = int(brief['target_seconds'])
    try:
        result = run_job(spec, str(workdir), progress)
        outputs, sizes = _collect_outputs(job, workdir, result)
    except Exception as exc:  # the engine may fail in any way; the worker must survive
        logger.exception('Studio job %s failed', job.id)
        _finish(job, JobStatus.FAILED, timezone.now(), error=str(exc) or exc.__class__.__name__)
        return
    job.refresh_from_db()
    job.outputs, job.sizes = outputs, sizes
    job.duration_seconds = int(result.get('duration_seconds') or 0) or None
    job.progress = 100
    job.stage = 'Ready'
    job.status = JobStatus.READY
    job.set_finished(timezone.now())
    job.save(update_fields=['outputs', 'sizes', 'duration_seconds', 'progress', 'stage', 'status',
                            'finished_at', 'expires_at'])
    notify_ready(job)
    queue_compression(job)


VIDEO_KINDS = ('laptop', 'phone')


def compress_job(job_id, kinds=None) -> dict:
    """Make a ready job's videos much lighter. The new file sits beside the original (which is deleted with the job, as always),
    and the job points at the light one, so streaming and downloading use it from then on. Runs on the site's ``media`` queue, one
    video at a time, so the site stays fast. Returns the per-video result."""
    from core import video_compress

    job = VideoJob.objects.filter(pk=job_id, status=JobStatus.READY).first()
    if job is None:
        return {}
    wanted = [k for k in (kinds or VIDEO_KINDS) if k in VIDEO_KINDS and (job.outputs or {}).get(k)]
    root = job_dir(job.id).resolve()
    for kind in wanted:
        state = (job.compression or {}).get(kind, {})
        # Only one compression runs at a time (the task holds a lock), so a "running" state seen here is left over from a
        # worker that died: it is redone instead of being skipped forever. A video made with an older, heavier recipe is redone too.
        if state.get('state') in ('done', 'skipped') and int(state.get('profile') or 1) >= video_compress.PROFILE:
            continue
        rel = job.outputs[kind]
        src = (root / rel).resolve()
        # Always start from the untouched original when it is still there, so redoing never compresses a compressed copy.
        original = src.with_name(src.name.replace('-light.mp4', '.mp4')) if src.name.endswith('-light.mp4') else src
        if original.is_file():
            src = original
        if root not in src.parents or not src.is_file():
            continue
        VideoJob.objects.filter(pk=job.pk).update(compression={**(job.compression or {}), kind: {'state': 'running'}})
        job.refresh_from_db()
        dst = src.with_name(f'{src.stem}-light.mp4')
        try:
            result = video_compress.compress_file(src, dst)
            if result.replaced:
                job.refresh_from_db()
                job.outputs = {**job.outputs, kind: str(dst.relative_to(root))}
                job.sizes = {**job.sizes, kind: result.after}
                job.compression = {**job.compression, kind: {'state': 'done', 'before': result.before, 'after': result.after, 'profile': video_compress.PROFILE}}
            else:
                job.refresh_from_db()
                job.compression = {**job.compression, kind: {'state': 'skipped', 'before': result.before, 'after': result.before, 'note': result.note, 'profile': video_compress.PROFILE}}
        except video_compress.CompressError as exc:
            job.refresh_from_db()
            job.compression = {**job.compression, kind: {'state': 'failed', 'note': str(exc)}}
        job.save(update_fields=['outputs', 'sizes', 'compression'])
    return job.compression


def queue_compression(job):
    """Lighten a finished video by itself, on the site's media queue, so nobody has to press the button. Never raises."""
    try:
        from .tasks import compress_job_task
        compress_job_task.apply_async(args=[str(job.id)], queue='media', countdown=60)
    except Exception:  # noqa: BLE001 - a queue problem must not undo a finished video
        logger.exception('Studio: could not queue compression for job %s', job.id)


def notify_ready(job):
    """Email the CEO and CTO that a video is waiting in the Studio. Never raises: a mail problem must not undo a video."""
    try:
        from django.contrib.auth import get_user_model
        from django.core.mail import send_mail
        users = get_user_model().objects.filter(role__in=('CEO', 'CTO'), is_active=True).exclude(email='')
        to = sorted({u.email for u in users})
        if not to:
            return
        title = job.topic.title_en
        link = f"{settings.FRONTEND_URL.rstrip('/')}/dashboard/studio"
        send_mail(
            subject=f'A new video is ready in the Studio: {title}',
            message=(f'The tutorial video "{title}" ({job.language.upper()}) has been generated and is waiting in the Studio.\n\n'
                     f'Watch or download it here: {link}\n\n'
                     f'It is kept for 7 days, then removed automatically.\n\nEduIgnite Studio'),
            from_email=None, recipient_list=to, fail_silently=True)
    except Exception:  # noqa: BLE001
        logger.exception('Studio ready email failed for job %s', job.id)


def _collect_outputs(job, workdir, result):
    files = dict((result or {}).get('files') or {})
    if (result or {}).get('study_notes'):
        files['study_notes'] = result['study_notes']
    root = workdir.resolve()
    outputs, sizes = {}, {}
    for key, rel in files.items():
        path = (root / str(rel)).resolve()
        if root not in path.parents or not path.is_file():
            continue
        outputs[key] = path.relative_to(root).as_posix()
        sizes[key] = path.stat().st_size
    for key in job.formats:
        if key not in outputs:
            raise ValueError(f'The engine did not produce the {key} video')
    return outputs, sizes


# ---------------------------------------------------------------------------
# Cleanup
# ---------------------------------------------------------------------------

def cleanup(now=None):
    """Delete every expired job (files and rows) and orphan folders. Returns (jobs deleted, orphans deleted)."""
    now = now or timezone.now()
    fail_stuck_jobs(now)
    expired = list(VideoJob.objects.filter(expires_at__isnull=False, expires_at__lte=now)
                   .exclude(status__in=RUNNING_STATUSES))
    for job in expired:
        remove_job_files(job.id)
        job.delete()
    orphans = 0
    root = studio_root()
    if root.is_dir():
        known = {str(pk) for pk in VideoJob.objects.values_list('pk', flat=True)}
        for child in root.iterdir():
            if child.name in known:
                continue
            if child.is_dir():
                shutil.rmtree(child, ignore_errors=True)
            else:
                child.unlink(missing_ok=True)
            orphans += 1
    return len(expired), orphans
