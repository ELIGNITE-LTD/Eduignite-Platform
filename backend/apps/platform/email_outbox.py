"""The outbox of emails that did not go out, and what happens when a working route exists.

* ``keep`` stores a failed email whole (called by core.email_service). Emails that would be useless later are not kept: password
  reset links expire in minutes, system alerts must never feed on themselves, operator tests and outreach have their own queue.
* ``resend_pending`` sends what is waiting, oldest first, through whichever route is chosen now.
* ``catch_up`` finds the people and schools that were created while email was not working, and who never signed in, and rebuilds
  their welcome email (in the school's language) into the outbox. Nobody gets the same welcome twice: anything already sent
  or waiting to the same address for the same event is skipped.
"""

from __future__ import annotations

import base64
import logging
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from .models import FailedEmail

logger = logging.getLogger(__name__)

NOT_KEPT = {'password_reset', 'partner_password_reset', 'system_alert', 'operator_test', 'outreach', 'customer_care_reply'}
MAX_ATTEMPTS = 8
MAX_AGE_DAYS = 30
BATCH = 40


def keep(*, event, to_email, to_name, subject, html, text, sender_name, reply_to_email, sender_email, headers, attachments, reason) -> None:
    """Remember a failed email so it can be sent later. Never raises: a full disk must not break the action that sent the email."""
    try:
        name = getattr(event, 'value', str(event))
        if name in NOT_KEPT:
            return
        FailedEmail.objects.create(
            event=name, to_email=to_email, to_name=to_name or '', subject=subject[:500], html=html, text=text or '',
            sender_name=(sender_name or '')[:120], sender_email=sender_email or '', reply_to_email=reply_to_email or '',
            headers=dict(headers or {}),
            attachments=[{'name': a.filename, 'content': base64.b64encode(a.content).decode('ascii')} for a in attachments or []],
            last_error=(reason or '')[:300],
        )
    except Exception:  # noqa: BLE001
        logger.exception('Could not keep a failed email for %s', to_email)


class _Attachment:
    def __init__(self, filename: str, content: bytes):
        self.filename, self.content = filename, content


def _send_one(row: FailedEmail, provider: str) -> bool:
    from core.email_service import EmailEvent, _deliver

    try:
        event = EmailEvent(row.event)
    except ValueError:
        return False
    return _deliver(
        provider, event=event, to_email=row.to_email, to_name=row.to_name, subject=row.subject, html=row.html, text=row.text,
        sender_name=row.sender_name, reply_to_email=row.reply_to_email or None, sender_email=row.sender_email or None,
        headers=row.headers or None, attachments=[_Attachment(a['name'], base64.b64decode(a['content'])) for a in row.attachments or []],
        record=False,
    )


def resend_pending(limit: int = BATCH) -> dict:
    """Send waiting emails through the current route. Stops early if the route itself is down (first failure), so one bad
    mailbox does not burn every email's attempts."""
    from apps.platform import runtime_config

    provider = runtime_config.email_provider()
    sent = failed = gave_up = 0
    cutoff = timezone.now() - timedelta(days=MAX_AGE_DAYS)
    for row in FailedEmail.objects.filter(status=FailedEmail.Status.PENDING).order_by('created_at')[:limit]:
        if row.created_at < cutoff or row.attempts >= MAX_ATTEMPTS:
            row.status = FailedEmail.Status.GAVE_UP
            row.html = row.text = ''
            row.attachments = []
            row.save(update_fields=['status', 'html', 'text', 'attachments'])
            gave_up += 1
            continue
        ok = _send_one(row, provider)
        row.attempts += 1
        if ok:
            row.status = FailedEmail.Status.SENT
            row.sent_at = timezone.now()
            row.html = row.text = ''
            row.attachments = []
            row.last_error = ''
            row.save(update_fields=['attempts', 'status', 'sent_at', 'html', 'text', 'attachments', 'last_error'])
            sent += 1
        else:
            row.last_error = 'The route did not accept it.'
            row.save(update_fields=['attempts', 'last_error'])
            failed += 1
            break
    remaining = FailedEmail.objects.filter(status=FailedEmail.Status.PENDING).count()
    return {'sent': sent, 'failed': failed, 'gave_up': gave_up, 'remaining': remaining}


def counts() -> dict:
    qs = FailedEmail.objects
    return {
        'waiting': qs.filter(status='pending').count(), 'sent': qs.filter(status='sent').count(), 'gave_up': qs.filter(status='gave_up').count(),
    }


# ---------------------------------------------------------------- catch up

def _already_handled(event: str, to_email: str) -> bool:
    return FailedEmail.objects.filter(event=event, to_email__iexact=to_email, status__in=['pending', 'sent']).exists()


def catch_up(days: int = 30, dry_run: bool = False) -> dict:
    """Rebuild the welcome emails of schools and school staff created in the last ``days`` days who never signed in.

    The mail itself is built by the normal builders, so the language follows the school. Built messages are stored as waiting
    emails (never sent from here); ``resend_pending`` sends them.
    """
    from django.contrib.auth import get_user_model

    from apps.schools.models import School
    from core import email_service as es

    since = timezone.now() - timedelta(days=max(1, min(int(days), 90)))
    User = get_user_model()
    plan = {'schools': 0, 'staff': 0, 'skipped_already_handled': 0}

    built: list = []
    token = es.CAPTURE.set(built)
    try:
        for school in School.objects.filter(created_at__gte=since).exclude(email=''):
            if _already_handled('school_created', school.email):
                plan['skipped_already_handled'] += 1
                continue
            principal = User.objects.filter(school=school, role='SCHOOL_ADMIN').first()
            if principal is not None and principal.last_login:
                continue
            es.send_school_onboarding_email(school, principal)
            plan['schools'] += 1
        staff_roles = {'SUB_ADMIN', 'TEACHER', 'BURSAR', 'LIBRARIAN'}
        for user in User.objects.filter(school__isnull=False, role__in=staff_roles, date_joined__gte=since, last_login__isnull=True, is_active=True).select_related('school'):
            if not user.email or user.email.endswith('.eduignite.local') or _already_handled('staff_account_created', user.email):
                if user.email:
                    plan['skipped_already_handled'] += 1
                continue
            es.send_staff_account_email(user)
            plan['staff'] += 1
    finally:
        es.CAPTURE.reset(token)

    if not dry_run:
        with transaction.atomic():
            for kw in built:
                keep(
                    event=kw['event'], to_email=kw['to_email'], to_name=kw.get('to_name', ''), subject=kw['subject'], html=kw['html'],
                    text=kw.get('text', ''), sender_name=kw.get('sender_name', ''), reply_to_email=kw.get('reply_to_email'),
                    sender_email=kw.get('sender_email'), headers=kw.get('headers'), attachments=kw.get('attachments') or [],
                    reason='Rebuilt after email was not working.',
                )
    plan['total'] = plan['schools'] + plan['staff']
    return plan
