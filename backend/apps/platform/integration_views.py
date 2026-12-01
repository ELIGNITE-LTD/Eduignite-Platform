"""CEO/CTO-only endpoint to read (masked) and rotate the AI + email keys.

The values here override the environment at runtime (see runtime_config), so a
founder can change the Gemini or Brevo key from the dashboard with no redeploy.
Keys are never returned in full - only whether they are set and the last 4 chars.
"""

from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.users.permissions import IsCEOOrCTO
from . import runtime_config
from .models import IntegrationSecrets


def _mask(value: str) -> str:
    value = value or ''
    if not value:
        return ''
    return ('•' * max(0, len(value) - 4)) + value[-4:] if len(value) > 4 else '••••'


class IntegrationSecretsView(APIView):
    """GET masked status; PATCH to rotate. CEO/CTO only."""

    permission_classes = [IsAuthenticated, IsCEOOrCTO]

    def _state(self):
        s = IntegrationSecrets.load()
        return Response({
            'gemini_api_key_set': bool(s.gemini_api_key),
            'gemini_api_key_masked': _mask(s.gemini_api_key),
            'gemini_model': s.gemini_model or '',
            'gemini_model_effective': runtime_config.gemini_model(),
            'brevo_api_key_set': bool(s.brevo_api_key),
            'brevo_api_key_masked': _mask(s.brevo_api_key),
            'email_provider': runtime_config.email_provider(),
            'smtp_email': s.smtp_email,
            'smtp_password_set': bool(s.smtp_password),
            'smtp_host': s.smtp_host,
            'smtp_port': s.smtp_port or None,
            'whatsapp_api_token_set': bool(s.whatsapp_api_token),
            'whatsapp_phone_number_id_set': bool(s.whatsapp_phone_number_id),
            'whatsapp_webhook_secret_set': bool(s.whatsapp_webhook_secret),
            'whatsapp_api_verified': bool(s.whatsapp_api_verified),
            'updated_at': s.updated_at,
            'updated_by': getattr(s.updated_by, 'name', '') if s.updated_by_id else '',
        })

    def get(self, request):
        return self._state()

    def patch(self, request):
        s = IntegrationSecrets.load()
        changed = []

        gk = str(request.data.get('gemini_api_key', '') or '').strip()
        if gk:
            s.gemini_api_key = gk
            changed.append('gemini_api_key')

        if 'gemini_model' in request.data:
            s.gemini_model = str(request.data.get('gemini_model') or '').strip()
            changed.append('gemini_model')

        bk = str(request.data.get('brevo_api_key', '') or '').strip()
        if bk:
            s.brevo_api_key = bk
            changed.append('brevo_api_key')

        for field in ('whatsapp_api_token', 'whatsapp_phone_number_id', 'whatsapp_webhook_secret'):
            value = str(request.data.get(field, '') or '').strip()
            if value:
                setattr(s, field, value)
                changed.append(field)
        if 'whatsapp_api_verified' in request.data:
            s.whatsapp_api_verified = bool(request.data.get('whatsapp_api_verified'))
            changed.append('whatsapp_api_verified')

        if changed:
            s.updated_by = request.user
            s.save()
            runtime_config.invalidate()

        return self._state()


class EmailProviderView(APIView):
    """CEO/CTO: switch email between Brevo and a mailbox (address + app password), and send what could not be sent.

    POST {provider: 'smtp', email, password, host?, port?, catch_up_days?}: the mailbox is logged in to first (nothing is saved if it
    refuses), then it becomes the route, then everything waiting in the outbox is sent in the school's own language(s).
    POST {provider: 'brevo'} switches back. GET shows the state and what is waiting. POST {action: 'resend'} sends what is waiting now.
    """

    permission_classes = [IsAuthenticated, IsCEOOrCTO]

    def _state(self, extra=None):
        from . import email_outbox

        s = IntegrationSecrets.load()
        data = {
            'provider': runtime_config.email_provider(),
            'smtp_email': s.smtp_email, 'smtp_password_set': bool(s.smtp_password), 'smtp_host': s.smtp_host, 'smtp_port': s.smtp_port or None,
            'brevo_key_set': bool(runtime_config.brevo_api_key()),
            'outbox': email_outbox.counts(),
        }
        data.update(extra or {})
        return Response(data)

    def get(self, request):
        return self._state()

    def post(self, request):
        from core import email_transport

        from . import email_outbox
        from .tasks import resend_failed_emails

        s = IntegrationSecrets.load()
        action = str(request.data.get('action') or '').strip().lower()
        provider = str(request.data.get('provider') or '').strip().lower()

        if action == 'preview':
            days = int(request.data.get('catch_up_days') or 30)
            return self._state({'catch_up': email_outbox.catch_up(days, dry_run=True)})

        if action == 'resend':
            return self._state({'result': email_outbox.resend_pending()})

        if provider == 'brevo':
            s.email_provider = 'brevo'
            s.updated_by = request.user
            s.save()
            runtime_config.invalidate()
            resend_failed_emails.delay()
            return self._state({'detail': 'Emails now go through Brevo. Anything waiting is being sent.'})

        if provider != 'smtp':
            return Response({'detail': 'Choose smtp or brevo.'}, status=400)

        email = str(request.data.get('email') or s.smtp_email or '').strip()
        password = email_transport.clean_password(str(request.data.get('password') or ''))
        if not password and email.lower() == (s.smtp_email or '').lower():
            password = s.smtp_password
        if '@' not in email:
            return Response({'detail': 'Enter the email address of the mailbox.'}, status=400)
        if not password:
            return Response({'detail': 'Enter the app password of the mailbox.'}, status=400)
        host = str(request.data.get('host') or '').strip()
        try:
            port = int(request.data.get('port') or 0)
        except (TypeError, ValueError):
            return Response({'detail': 'The port must be a number such as 587.'}, status=400)
        try:
            host, port = email_transport.verify(email, password, host, port)
        except email_transport.SmtpProblem as exc:
            return Response({'detail': str(exc)}, status=400)

        s.smtp_email, s.smtp_password, s.smtp_host, s.smtp_port = email, password, host, port
        s.email_provider = 'smtp'
        s.updated_by = request.user
        s.save()
        runtime_config.invalidate()

        days = int(request.data.get('catch_up_days') or 30)
        rebuilt = email_outbox.catch_up(days)
        resend_failed_emails.delay()
        return self._state({
            'detail': 'The mailbox works and is now used for all emails. Emails that did not go out are being sent now.',
            'catch_up': rebuilt,
        })
