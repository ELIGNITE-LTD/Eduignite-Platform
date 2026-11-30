"""Pay links: the authenticated "give me a link" endpoint and the public page's API.

Public endpoints (no login) return only the school name, the pupil's name and
class, and amounts. Anything about a link that is unknown, revoked or expired
answers with a state and never with data.
"""

import logging

from rest_framework import status as http_status
from rest_framework.decorators import api_view, authentication_classes, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle, SimpleRateThrottle

from . import paylinks
from .processing import STAFF_ROLES

logger = logging.getLogger(__name__)


# --- Throttles ---------------------------------------------------------------
# Rates live on the classes (not DEFAULT_THROTTLE_RATES) so they travel with the
# feature. Two keys for every public call: the caller's IP, and the link itself,
# so one leaked link cannot be hammered from many addresses either.
class PayLinkIPThrottle(AnonRateThrottle):
    scope = 'pay_link_ip'
    rate = '60/min'


class PayLinkTokenThrottle(SimpleRateThrottle):
    scope = 'pay_link_token'
    rate = '40/min'

    def get_cache_key(self, request, view):
        token = str(view.kwargs.get('token', ''))[:64]
        return self.cache_format % {'scope': self.scope, 'ident': token}


class PayLinkPayIPThrottle(AnonRateThrottle):
    """Each accepted call raises a prompt on a real phone: much tighter."""
    scope = 'pay_link_pay_ip'
    rate = '10/min'


class PayLinkPayTokenThrottle(PayLinkTokenThrottle):
    scope = 'pay_link_pay_token'
    rate = '6/min'


class PayLinkCreateThrottle(SimpleRateThrottle):
    scope = 'pay_link_create'
    rate = '60/min'

    def get_cache_key(self, request, view):
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated:
            return None
        return self.cache_format % {'scope': self.scope, 'ident': user.pk}


PUBLIC_READ_THROTTLES = [PayLinkIPThrottle, PayLinkTokenThrottle]
PUBLIC_PAY_THROTTLES = [PayLinkPayIPThrottle, PayLinkPayTokenThrottle]


# --- Helpers -----------------------------------------------------------------
def _unavailable(state):
    """The same friendly answer for every dead link, with no data in it."""
    if state == 'not_found':
        return Response({'state': 'not_found'}, status=http_status.HTTP_404_NOT_FOUND)
    return Response({'state': state}, status=http_status.HTTP_410_GONE)


def _error(exc):
    body = {'code': exc.code, 'detail': exc.message, **exc.extra}
    return Response(body, status=exc.http_status)


def _student_from(request):
    from django.core.exceptions import ValidationError
    from apps.students import api as students_api

    student_id = str(request.data.get('student_id') or '').strip()[:64]
    if not student_id:
        return None
    try:
        return students_api.get_student_by_id_or_user(student_id)
    except (ValidationError, ValueError):
        return None


def _can_create_for(user, student):
    """Who may be given a link: the pupil, a linked parent, and staff of the SAME school."""
    from apps.students import api as students_api

    role = str(getattr(user, 'role', '') or '').upper()
    if role in STAFF_ROLES:
        return bool(user.school_id) and student.school_id == user.school_id
    if role == 'STUDENT':
        return student.user_id is not None and student.user_id == user.id
    if role == 'PARENT':
        return students_api.is_guardian_of(user, student)
    return False


# --- Authenticated: create or reuse -------------------------------------------
@api_view(['POST'])
@permission_classes([IsAuthenticated])
@throttle_classes([PayLinkCreateThrottle])
def pay_link_create(request):
    """Create or reuse the active pay link of a student. Body: ``{"student_id": "<id>"}``.

    Staff may add ``"renew": true`` to revoke the old link and issue a new one.
    """
    student = _student_from(request)
    # One answer for "no such student" and "not yours": do not confirm that an id exists.
    if student is None or not _can_create_for(request.user, student):
        return Response({'detail': 'No such student.'}, status=http_status.HTTP_404_NOT_FOUND)

    renew = bool(request.data.get('renew')) and str(request.user.role).upper() in STAFF_ROLES
    link, created = paylinks.issue_link(student, request.user, renew=renew)
    return Response(paylinks.creator_payload(link),
                    status=http_status.HTTP_201_CREATED if created else http_status.HTTP_200_OK)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@throttle_classes([PayLinkCreateThrottle])
def pay_link_revoke(request):
    """Staff only: revoke every active link of a student of their own school."""
    student = _student_from(request)
    role = str(getattr(request.user, 'role', '') or '').upper()
    if student is None or role not in STAFF_ROLES or student.school_id != request.user.school_id:
        return Response({'detail': 'No such student.'}, status=http_status.HTTP_404_NOT_FOUND)
    count = paylinks.revoke_links(student)
    return Response({'revoked': count})


# --- Public ---------------------------------------------------------------------
@api_view(['GET'])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes(PUBLIC_READ_THROTTLES)
def pay_link_detail(request, token):
    link, state = paylinks.resolve_link(token)
    if state != 'active':
        return _unavailable(state)
    return Response(paylinks.public_payload(link))


@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes(PUBLIC_PAY_THROTTLES)
def pay_link_pay(request, token):
    link, state = paylinks.resolve_link(token)
    if state != 'active':
        return _unavailable(state)

    data = request.data if hasattr(request.data, 'get') else {}
    try:
        txn, created = paylinks.start_payment(
            link,
            phone=data.get('phone'),
            amount=data.get('amount'),
            payer_name=data.get('payer_name', ''),
            operator=data.get('operator'),
        )
    except paylinks.PayLinkError as exc:
        return _error(exc)

    return Response({
        'transaction': txn.transaction_id,
        'status': 'pending',
        'amount': int(txn.amount),
        'currency': txn.currency,
        'message': 'Approve the payment prompt on your phone.',
        'poll_after_seconds': 4,
        'already_started': not created,
    }, status=http_status.HTTP_201_CREATED if created else http_status.HTTP_200_OK)


@api_view(['GET'])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes(PUBLIC_READ_THROTTLES)
def pay_link_status(request, token, transaction):
    # A payment already started keeps reporting even if the link has since
    # expired or been revoked: the money may still arrive. It only ever
    # answers about a transaction that belongs to this very link.
    link, state = paylinks.resolve_link(token)
    if link is None:
        return _unavailable('not_found')
    body = paylinks.transaction_status(link, transaction)
    if body is None:
        return _unavailable('not_found')
    return Response(body)
