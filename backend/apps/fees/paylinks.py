"""Pay links: a small personal link a person opens in any browser to pay what a pupil owes.

Everything money-related is reused, not reinvented:

  * What is owed is read LIVE from ``StudentSchoolFeeRecord`` (the ledger the
    Fee Records tab and the bursar already use), never stored on the link.
  * The collection goes through the same Fapshi integration (``fapshi.direct_pay``)
    and lands in the same ``GatewayTransaction`` -> ``apply_successful_transaction``
    -> ``Payment`` / ``Invoice`` / receipt path as every other gateway payment, so
    the webhook and the ``reconcile_fapshi_payments`` command keep working.
  * Nothing is believed on the page's say-so: success is only reported once
    ``sync_transaction`` (a fresh Fapshi status call) says so.

Only school fees are payable here. Platform subscriptions, AI credits and app
purchases are deliberately NOT reachable from a pay link (extension point:
add a ``purpose`` to ``PayLink`` and a resolver next to ``amount_due``).
"""

import logging
import re
import uuid
from datetime import timedelta
from decimal import Decimal, InvalidOperation

from django.conf import settings
from django.core.cache import cache
from django.db import transaction
from django.db.models import F
from django.utils import timezone

from . import fapshi
from .ledger import MONEY_ZERO, fee_payment_state, quantize_money
from .models import GatewayTransaction, PayLink

logger = logging.getLogger(__name__)

# A prompt raised this recently, and not yet answered, is "in flight".
IN_FLIGHT_WINDOW = timedelta(minutes=10)
# Fapshi allows 6 status calls per minute per transaction: however often the
# page polls, re-read from Fapshi at most once every few seconds.
STATUS_SYNC_SECONDS = 5

CURRENCY = 'XAF'


class PayLinkError(Exception):
    """A refusal with a stable ``code`` the page can translate."""

    def __init__(self, code, message, http_status=400, **extra):
        super().__init__(message)
        self.code = code
        self.message = message
        self.http_status = http_status
        self.extra = extra


# ---------------------------------------------------------------------------
# Small pure helpers (unit tested)
# ---------------------------------------------------------------------------
def mask_phone(phone):
    """A value that is safe to log: first two and last two digits only."""
    digits = re.sub(r'\D', '', str(phone or ''))
    if len(digits) <= 4:
        return '***'
    return f'{digits[:2]}***{digits[-2:]}'


def mask_token(token):
    return f'{str(token or "")[:4]}...'


def pay_link_url(link):
    base = str(getattr(settings, 'PAY_LINK_BASE_URL', '') or 'https://eduignite.online').rstrip('/')
    return f'{base}/pay/{link.token}'


def min_amount():
    return max(int(getattr(settings, 'PAY_LINK_MIN_AMOUNT', 500)), fapshi.MINIMUM_AMOUNT)


def normalize_cameroon_phone(raw):
    """The payer's number as Fapshi wants it (9 digits, 6XXXXXXXX), or raise PayLinkError.

    Uses the platform's existing phone normaliser (customer_care.whatsapp),
    which accepts ``677 12 34 56``, ``+237677123456`` and ``00237...`` and
    rejects anything ambiguous.
    """
    from apps.customer_care.whatsapp import InvalidPhoneNumber, normalize_phone

    try:
        number = normalize_phone(raw)
    except InvalidPhoneNumber:
        number = ''
    if not (number.startswith('237') and len(number) == 12):
        raise PayLinkError('invalid_phone', 'Enter a valid Cameroon mobile money number, for example 677 12 34 56.')
    return number[3:]


def parse_amount(raw):
    """A whole number of XAF, or raise PayLinkError."""
    if isinstance(raw, bool) or raw in (None, ''):
        raise PayLinkError('invalid_amount', 'Enter the amount you want to pay.')
    try:
        value = Decimal(str(raw).strip().replace(' ', '').replace(',', ''))
    except (InvalidOperation, ValueError):
        raise PayLinkError('invalid_amount', 'The amount must be a number.')
    if not value.is_finite() or value != value.to_integral_value() or value <= 0:
        raise PayLinkError('invalid_amount', 'The amount must be a whole number of XAF.')
    return value


def clean_payer_name(raw):
    return re.sub(r'\s+', ' ', re.sub(r'[\x00-\x1f\x7f<>]', '', str(raw or ''))).strip()[:80]


# ---------------------------------------------------------------------------
# Links
# ---------------------------------------------------------------------------
def expiry_days():
    return max(int(getattr(settings, 'PAY_LINK_EXPIRY_DAYS', 30)), 1)


def issue_link(student, user, *, renew=False):
    """Reuse the student's active link, or issue one. ``renew`` revokes the old ones first.

    Returns ``(link, created)``.
    """
    with transaction.atomic():
        # Serialise on the student's links so two taps cannot issue two.
        existing = list(PayLink.objects.select_for_update().filter(student=student, revoked_at__isnull=True))
        now = timezone.now()
        if renew:
            for link in existing:
                link.revoked_at = now
                link.save(update_fields=['revoked_at', 'modified'])
            existing = []
        for link in sorted(existing, key=lambda item: item.created, reverse=True):
            if link.expires_at > now:
                return link, False
        return PayLink.objects.create(
            school=student.school, student=student, created_by=user,
            expires_at=now + timedelta(days=expiry_days()),
        ), True


def revoke_links(student):
    now = timezone.now()
    return PayLink.objects.filter(student=student, revoked_at__isnull=True).update(revoked_at=now, modified=now)


def resolve_link(token):
    """``(link, state)`` where state is 'active', 'expired', 'revoked' or 'not_found'."""
    token = str(token or '')
    if not (16 <= len(token) <= 64) or not re.fullmatch(r'[A-Za-z0-9_-]+', token):
        return None, 'not_found'
    link = (
        PayLink.objects.select_related('school', 'student__user', 'student__school_class')
        .filter(token=token).first()
    )
    if link is None:
        return None, 'not_found'
    if link.revoked_at is not None or link.school.is_drafted:
        return link, 'revoked'
    if link.is_expired():
        return link, 'expired'
    return link, 'active'


# ---------------------------------------------------------------------------
# What is owed (live)
# ---------------------------------------------------------------------------
def applicable_fees(student):
    """The fee types that apply to this pupil, oldest due date first.

    Same rule as the dashboard "my fees": a fee with no class targets every
    class, and one with no sub-school targets every sub-school.
    """
    from django.db.models import Q

    from .models import FeeStructure

    klass = student.school_class
    class_q = Q(school_class__isnull=True)
    sub_q = Q(sub_school__isnull=True)
    if klass is not None:
        class_q |= Q(school_class_id=klass.id)
        if klass.sub_school_id:
            sub_q |= Q(sub_school_id=klass.sub_school_id)
    return list(
        FeeStructure.objects.filter(school_id=student.school_id, role='STUDENT')
        .filter(class_q & sub_q)
        .order_by(F('due_date').asc(nulls_last=True), 'academic_year', 'name')
    )


def fee_items(student):
    """``[{'label', 'due'}]`` computed live; settled fees are left out.

    Fee types (what the fee screens and the bursar's record-payment form use)
    come first, through the same ``fee_payment_state`` the payment form uses
    (pending and confirmed money counts). A school that only uses per-class
    school-fee records (the Fee Records tab) is read from those instead.
    """
    from .models import StudentSchoolFeeRecord

    items = []
    fees = applicable_fees(student)
    if fees:
        for fee in fees:
            state = fee_payment_state(student.user, fee, student=student)
            if state['outstanding'] > MONEY_ZERO:
                items.append({'label': fee.name, 'due': int(state['outstanding'])})
        return items

    records = (
        StudentSchoolFeeRecord.objects.filter(student=student, is_active=True)
        .exclude(status=StudentSchoolFeeRecord.STATUS_PAID)
        .select_related('fee_assignment')
        .order_by('fee_assignment__academic_year', 'created')
    )
    for record in records:
        due = quantize_money(record.balance)
        if due > MONEY_ZERO:
            items.append({'label': f'School fees {record.fee_assignment.academic_year}'.strip(), 'due': int(due)})
    return items


def allocate(student, amount):
    """Split ``amount`` over the fees still owed, oldest first.

    Returns ``[(fee_or_None, Decimal)]``. A school with no fee types gets
    ``[(None, amount)]`` (credited to the fee records instead). Anything beyond
    what is owed (the balance moved since the click) stays on the first
    payment, the way the ledger keeps a surplus.
    """
    amount = quantize_money(amount)
    remaining = amount
    out = []
    for fee in applicable_fees(student):
        if remaining <= MONEY_ZERO:
            break
        room = fee_payment_state(student.user, fee, student=student)['outstanding']
        if room <= MONEY_ZERO:
            continue
        part = min(room, remaining)
        out.append([fee, part])
        remaining -= part
    if not out:
        return [(None, amount)]
    out[0][1] += remaining
    return [(fee, part) for fee, part in out]


def amount_due(student):
    return sum(item['due'] for item in fee_items(student))


def _language_hint(school):
    return 'en' if str(getattr(school, 'subsystem', '')).lower() == 'anglophone' else 'fr'


def _small_logo(school):
    """Only a short http(s) URL; never an embedded (data:) image, which can be megabytes."""
    logo = str(school.logo or '').strip()
    return logo if logo.startswith(('http://', 'https://')) and len(logo) <= 500 else None


def public_payload(link):
    """Exactly what a person holding the link may see: school, pupil name, class, amounts."""
    student = link.student
    items = fee_items(student)
    class_name = student.school_class.name if student.school_class_id else (student.student_class or '')
    return {
        'school_name': link.school.name,
        'school_logo': _small_logo(link.school),
        'student_name': student.display_name,
        'class_name': class_name,
        'items': items,
        'amount_due': sum(item['due'] for item in items),
        'currency': CURRENCY,
        'expires_at': link.expires_at.isoformat(),
        'language_hint': _language_hint(link.school),
        'min_amount': min_amount(),
    }


def creator_payload(link):
    return {
        'url': pay_link_url(link),
        'expires_at': link.expires_at.isoformat(),
        'amount_due': amount_due(link.student),
        'currency': CURRENCY,
        'student_name': link.student.display_name,
    }


# ---------------------------------------------------------------------------
# Paying
# ---------------------------------------------------------------------------
def _in_flight(link):
    return (
        GatewayTransaction.objects.filter(
            pay_link=link, status=GatewayTransaction.STATUS_PENDING, processed=False,
            created__gte=timezone.now() - IN_FLIGHT_WINDOW,
        ).exclude(provider_transaction_id='').order_by('-created').first()
    )


def start_payment(link, *, phone, amount, payer_name='', operator=None):
    """Raise the mobile money prompt. Returns ``(txn, created)``.

    Idempotent: a repeated click with the same number and amount while the first
    prompt is still waiting returns that same transaction instead of prompting
    again. A different request while one is waiting is refused (409), so the
    same pupil is never charged twice at once.
    """
    if not fapshi.is_configured():
        raise PayLinkError('gateway_unavailable', 'Mobile money is not available right now. Please try again later.', 503)

    local_phone = normalize_cameroon_phone(phone)
    value = parse_amount(amount)
    failure = None

    with transaction.atomic():
        # Lock the link: concurrent clicks queue here, and the second one sees the first's row.
        link = PayLink.objects.select_for_update(of=('self',)).select_related('school', 'student__user').get(pk=link.pk)
        if not link.is_active() or link.school.is_drafted:
            raise PayLinkError('link_unavailable', 'This payment link is no longer valid.', 410)

        student = link.student
        due = amount_due(student)
        if due <= 0:
            raise PayLinkError('nothing_to_pay', 'Nothing is owed right now.')
        floor = min(min_amount(), due)  # the last small balance can always be cleared
        if value < floor:
            raise PayLinkError('amount_too_small', f'The smallest payment is {floor} XAF.', min_amount=floor)
        if value > due:
            raise PayLinkError('amount_exceeds_due', f'You cannot pay more than {due} XAF.', max_amount=due)

        waiting = _in_flight(link)
        if waiting is not None:
            if int(waiting.amount) == int(value) and waiting.phone_number == local_phone:
                return waiting, False
            raise PayLinkError(
                'payment_in_progress',
                'A payment is already waiting for approval on a phone. Approve it, or wait a few minutes.',
                409, transaction=waiting.transaction_id)

        txn = GatewayTransaction.objects.create(
            provider=GatewayTransaction.PROVIDER_FAPSHI,
            purpose=GatewayTransaction.PURPOSE_SCHOOL_FEES,
            school=link.school,
            initiated_by=None,
            beneficiary=student.user,
            student=student,
            pay_link=link,
            payer_name=clean_payer_name(payer_name),
            amount=value,
            currency=CURRENCY,
            phone_number=local_phone,
            gateway=fapshi.resolve_medium(operator) or '',
            transaction_id=f'EI-PL-{uuid.uuid4().hex[:16].upper()}',
            environment=fapshi.current_environment(),
            status=GatewayTransaction.STATUS_PENDING,
        )

        # Fapshi is called inside the lock on purpose: a second click must not
        # be able to start its own prompt while this one is half-created.
        try:
            result = fapshi.direct_pay(
                amount=int(value), phone=local_phone, external_id=txn.transaction_id,
                medium=txn.gateway or None, name=txn.payer_name or student.display_name,
                message=f'School fees: {link.school.name}'[:200],
            )
        except fapshi.FapshiError as exc:
            logger.warning('Pay-link direct-pay failed for %s: %s', txn.transaction_id, exc)
            # No transId means there is nothing the reconciler could ever ask about.
            txn.status = GatewayTransaction.STATUS_FAILED
            txn.status_reason = str(exc)[:255]
            txn.save(update_fields=['status', 'status_reason', 'modified'])
            # Raised after the block so the failed attempt is committed, not rolled back.
            failure = PayLinkError('gateway_error', 'The payment could not be started. Please check the number and try again.', 502)
        else:
            txn.provider_transaction_id = str(result.get('transId') or '')
            txn.raw_response = result
            if not txn.provider_transaction_id:
                logger.error('Fapshi returned no transId for %s', txn.transaction_id)
                txn.status = GatewayTransaction.STATUS_FAILED
                txn.status_reason = 'No transaction id from the gateway.'
                txn.save(update_fields=['status', 'status_reason', 'raw_response', 'modified'])
                failure = PayLinkError('gateway_error', 'The payment could not be started. Please try again.', 502)
            else:
                txn.save(update_fields=['provider_transaction_id', 'raw_response', 'modified'])
    if failure is not None:
        raise failure
    logger.info('Pay-link payment started %s link=%s phone=%s amount=%s',
                txn.transaction_id, mask_token(link.token), mask_phone(local_phone), value)
    return txn, True


def transaction_status(link, transaction_id):
    """What the page needs while it waits: pending / success / failed (+ receipt or reason)."""
    from .fapshi_views import sync_transaction
    from .utils import receipt_verification

    txn = (
        GatewayTransaction.objects.select_related('payment')
        .filter(pay_link=link, transaction_id=str(transaction_id)).first()
    )
    if txn is None:
        return None

    if txn.status == GatewayTransaction.STATUS_PENDING and not txn.processed:
        if cache.add(f'paylink:sync:{txn.pk}', 1, STATUS_SYNC_SECONDS):
            try:
                txn = sync_transaction(txn)
            except fapshi.FapshiError as exc:
                logger.info('Pay-link status check failed for %s: %s', txn.transaction_id, exc)

    body = {'transaction': txn.transaction_id, 'amount': int(txn.amount), 'currency': txn.currency}
    if txn.status == GatewayTransaction.STATUS_SUCCESS and txn.processed:
        from .models import Payment

        # One payment per fee it settled; the first is the main receipt.
        payments = list(
            Payment.objects.filter(source=Payment.SOURCE_PAY_LINK, notes__contains=f'[{txn.transaction_id}]')
            .order_by('created')
        ) or ([txn.payment] if txn.payment_id else [])
        receipts = []
        for payment in payments:
            receipts.append({
                'receipt_number': payment.receipt_number or '',
                'amount': int(payment.amount),
                'verify_url': receipt_verification(payment).get('verify_url', ''),
            })
        body.update({
            'status': 'success',
            'receipt': receipts[0] if receipts else {'receipt_number': '', 'amount': int(txn.amount), 'verify_url': ''},
            'receipts': receipts,
        })
    elif txn.status in (GatewayTransaction.STATUS_FAILED, GatewayTransaction.STATUS_CANCELLED):
        body.update({'status': 'failed', 'reason_code': failure_code(txn), 'reason': failure_reason(txn)})
    else:
        body['status'] = 'pending'
    return body


def failure_code(txn):
    return 'cancelled' if txn.status == GatewayTransaction.STATUS_CANCELLED else 'declined'


def failure_reason(txn):
    """A plain sentence; never the gateway's raw text."""
    if txn.status == GatewayTransaction.STATUS_CANCELLED:
        return 'The payment was cancelled on the phone. No money was taken.'
    return 'The payment was not approved, or the account has too little money. No money was taken.'
