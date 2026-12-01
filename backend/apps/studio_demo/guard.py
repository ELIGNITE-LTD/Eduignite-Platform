"""The one switch that decides whether demo commands may touch the database."""
import os

from django.core.management.base import CommandError

PRODUCTION_HOST_MARKERS = ('eduignite.online',)


def demo_mode_enabled(environ=None) -> bool:
    env = os.environ if environ is None else environ
    flag = env.get('DEMO_MODE', '').strip().lower() in ('1', 'true', 'yes')
    return env.get('ENVIRONMENT', '').strip().lower() == 'demo' or flag


def require_demo_mode(environ=None, db_host: str = '') -> None:
    """Raise unless this process is explicitly a demo stack. Never touches production data."""
    env = os.environ if environ is None else environ
    if not demo_mode_enabled(env):
        raise CommandError(
            'Refusing to run: this command only works in a demo stack (set ENVIRONMENT=demo). '
            'It creates and deletes fake data and must never run against real data.'
        )
    host = (db_host or env.get('DB_HOST', '')).lower()
    if any(marker in host for marker in PRODUCTION_HOST_MARKERS):
        raise CommandError('Refusing to run: the database host looks like production.')
