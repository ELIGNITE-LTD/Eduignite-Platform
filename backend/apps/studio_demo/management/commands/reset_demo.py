"""Reset the demo database to a known state: what a recording created is gone for the next take.

Demo mode only. Two ways:

* ``reset_demo`` (slow, about a minute): drop the whole schema, migrate, reseed, then keep a
  snapshot of the result as a template database called ``<name>_tpl``.
* ``reset_demo --fast`` (about a second): drop the demo database and clone it again from the
  snapshot. Falls back to the slow way when there is no snapshot yet.

Run the demo backend with DB_CONN_MAX_AGE=0 so no connection outlives a fast reset.
"""
import psycopg2
from django.core.cache import cache
from django.core.management import call_command
from django.core.management.base import BaseCommand
from django.db import connection

from apps.studio_demo.guard import require_demo_mode


def _admin_connection():
    s = connection.settings_dict
    conn = psycopg2.connect(
        dbname='postgres', user=s['USER'], password=s['PASSWORD'],
        host=s['HOST'] or 'localhost', port=s['PORT'] or 5432,
        sslmode=(s.get('OPTIONS') or {}).get('sslmode', 'prefer'),
    )
    conn.autocommit = True
    return conn


RESET_LOCK_ID = 7_341_902_118  # one number shared by every reset of the demo database


class _ResetLock:
    """Make resets take turns. The demo backend resets the database when it starts (migrate and reseed, about a minute)
    and the studio worker resets it before every take: without this they wipe each other's work. The lock lives on a
    connection to the always-present ``postgres`` database and is released when the reset ends."""

    def __enter__(self):
        self.conn = _admin_connection()
        self.conn.cursor().execute('SELECT pg_advisory_lock(%s)', [RESET_LOCK_ID])
        return self

    def __exit__(self, *exc):
        try:
            self.conn.cursor().execute('SELECT pg_advisory_unlock(%s)', [RESET_LOCK_ID])
        finally:
            self.conn.close()


def _snapshot_name() -> str:
    return f"{connection.settings_dict['NAME']}_tpl"


def _kick_others(cur, dbname: str) -> None:
    cur.execute(
        'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = %s AND pid <> pg_backend_pid()',
        [dbname],
    )


class Command(BaseCommand):
    help = 'Reset the demo database and reseed the demo school (demo mode only).'

    def add_arguments(self, parser):
        parser.add_argument('--no-seed', action='store_true', help='Only wipe and migrate, do not reseed.')
        parser.add_argument('--fast', action='store_true', help='Restore from the snapshot (about a second).')

    def handle(self, *args, **options):
        require_demo_mode(db_host=str(connection.settings_dict.get('HOST') or ''))
        with _ResetLock():
            self._reset(options)

    def _reset(self, options):
        name, tpl = connection.settings_dict['NAME'], _snapshot_name()
        connection.close()
        if options['fast'] and self._restore(name, tpl):
            self.stdout.write('Demo database restored from snapshot.')
            return
        with connection.cursor() as cursor:
            cursor.execute('DROP SCHEMA public CASCADE')
            cursor.execute('CREATE SCHEMA public')
        connection.close()
        call_command('migrate', interactive=False, verbosity=0)
        try:
            cache.clear()
        except Exception:  # in-process cache in the demo stack; failing to clear it is harmless
            pass
        self.stdout.write('Demo database wiped and migrated.')
        if not options['no_seed']:
            call_command('seed_demo_school', stdout=self.stdout)
            connection.close()
            self._snapshot(name, tpl)

    def _restore(self, name: str, tpl: str) -> bool:
        conn = _admin_connection()
        try:
            cur = conn.cursor()
            cur.execute('SELECT 1 FROM pg_database WHERE datname = %s', [tpl])
            if not cur.fetchone():
                return False
            cur.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')
            cur.execute(f'CREATE DATABASE "{name}" TEMPLATE "{tpl}"')
            return True
        finally:
            conn.close()

    def _snapshot(self, name: str, tpl: str) -> None:
        conn = _admin_connection()
        try:
            cur = conn.cursor()
            cur.execute(f'DROP DATABASE IF EXISTS "{tpl}" WITH (FORCE)')
            _kick_others(cur, name)
            cur.execute(f'CREATE DATABASE "{tpl}" TEMPLATE "{name}"')
            self.stdout.write(f'Snapshot saved as {tpl}.')
        finally:
            conn.close()
