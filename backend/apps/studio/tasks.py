"""Celery tasks. All of them use the dedicated ``studio`` queue so the site's normal worker never runs them."""

from celery import shared_task

from . import services

QUEUE = 'studio'


@shared_task(queue=QUEUE)
def plan_daily_video():
    job = services.plan_daily()
    return str(job.id) if job else None


# The default 30 minute task limit is far too short for a video; 3 hours matches the stuck-job rule.
@shared_task(queue=QUEUE, soft_time_limit=3 * 3600 - 60, time_limit=3 * 3600)
def run_next_video():
    return services.run_next()


@shared_task(queue=QUEUE)
def cleanup_studio():
    jobs, orphans = services.cleanup()
    return {'jobs': jobs, 'orphans': orphans}
