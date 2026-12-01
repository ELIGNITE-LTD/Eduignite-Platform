"""Runtime integration config: DB-first (CEO/CTO-editable), env fallback.

The AI and email layers call these instead of reading settings directly, so a
founder can rotate the Gemini/Brevo keys from the dashboard and have it take
effect immediately, with the environment value as the baseline.
"""

import time

from django.conf import settings

_CACHE = {'at': 0.0, 'gemini_api_key': None, 'gemini_model': None, 'brevo_api_key': None,
          'email_provider': None, 'smtp_email': None, 'smtp_password': None, 'smtp_host': None, 'smtp_port': None}
_TTL = 20  # seconds — fresh enough to reflect a dashboard change almost at once


def _row():
    try:
        from .models import IntegrationSecrets
        return IntegrationSecrets.load()
    except Exception:
        return None


def _refresh():
    row = _row()
    _CACHE['gemini_api_key'] = (getattr(row, 'gemini_api_key', '') or '').strip()
    _CACHE['gemini_model'] = (getattr(row, 'gemini_model', '') or '').strip()
    _CACHE['brevo_api_key'] = (getattr(row, 'brevo_api_key', '') or '').strip()
    _CACHE['email_provider'] = (getattr(row, 'email_provider', '') or '').strip().lower()
    _CACHE['smtp_email'] = (getattr(row, 'smtp_email', '') or '').strip()
    _CACHE['smtp_password'] = (getattr(row, 'smtp_password', '') or '').strip()
    _CACHE['smtp_host'] = (getattr(row, 'smtp_host', '') or '').strip()
    _CACHE['smtp_port'] = int(getattr(row, 'smtp_port', 0) or 0)
    _CACHE['at'] = time.time()


def _cached(field):
    if time.time() - _CACHE['at'] > _TTL or _CACHE[field] is None:
        _refresh()
    return _CACHE[field]


def gemini_api_key() -> str:
    return _cached('gemini_api_key') or getattr(settings, 'GEMINI_API_KEY', '') or ''


def gemini_model() -> str:
    return _cached('gemini_model') or getattr(settings, 'GEMINI_MODEL', 'gemini-2.5-flash') or 'gemini-2.5-flash'


def brevo_api_key() -> str:
    return _cached('brevo_api_key') or getattr(settings, 'BREVO_API_KEY', '') or ''


def email_provider() -> str:
    """'brevo' or 'smtp': the founders' choice, else EMAIL_PROVIDER from the environment (Brevo by default)."""
    return _cached('email_provider') or str(getattr(settings, 'EMAIL_PROVIDER', 'brevo') or 'brevo').lower()


def smtp_account() -> dict:
    return {'email': _cached('smtp_email'), 'password': _cached('smtp_password'), 'host': _cached('smtp_host'), 'port': _cached('smtp_port') or 0}


def invalidate():
    _CACHE['at'] = 0.0
