import logging

from celery import shared_task

logger = logging.getLogger(__name__)


@shared_task(name='apps.platform.tasks.resend_failed_emails')
def resend_failed_emails(max_rounds: int = 10) -> dict:
    """Send the emails that did not go out, through whichever route works now. Stops when the route stops accepting mail."""
    from . import email_outbox, runtime_config

    runtime_config.invalidate()
    total = {'sent': 0, 'failed': 0, 'gave_up': 0, 'remaining': 0}
    for _ in range(max_rounds):
        result = email_outbox.resend_pending()
        for key in ('sent', 'failed', 'gave_up'):
            total[key] += result[key]
        total['remaining'] = result['remaining']
        if result['failed'] or not result['remaining'] or not (result['sent'] or result['gave_up']):
            break
    if total['sent'] or total['failed']:
        logger.info('Failed-email resend: %s', total)
    return total
