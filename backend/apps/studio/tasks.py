"""Celery tasks. All of them use the dedicated ``studio`` queue so the site's normal worker never runs them."""

from celery import shared_task

from . import services

QUEUE = 'studio'


@shared_task(queue=QUEUE)
def plan_daily_video():
    job = services.plan_daily()
    return str(job.id) if job else None


# The default 30 minute task limit is far too short for a video; 6 hours matches the stuck-job rule.
@shared_task(queue=QUEUE, soft_time_limit=6 * 3600 - 60, time_limit=6 * 3600)
def run_next_video():
    return services.run_next()


@shared_task(queue=QUEUE)
def cleanup_studio():
    jobs, orphans = services.cleanup()
    return {'jobs': jobs, 'orphans': orphans}


# Compression runs on the site's own worker (the studio stack is only up at night), on a queue of its own, one video at a time.
@shared_task(queue='media', soft_time_limit=3 * 3600 - 60, time_limit=3 * 3600)
def compress_job_task(job_id, kinds=None):
    from core.media_lock import one_at_a_time

    with one_at_a_time('studio-compress') as got:
        if not got:
            compress_job_task.apply_async(args=[job_id, kinds], queue='media', countdown=120)
            return 'busy'
        return services.compress_job(job_id, kinds)
