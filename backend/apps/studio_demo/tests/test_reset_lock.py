"""Resets of the demo database must take turns (the demo backend and the studio worker both reset it)."""

from django.test import SimpleTestCase

from apps.studio_demo.management.commands.reset_demo import RESET_LOCK_ID, _admin_connection, _ResetLock


def _try_lock(conn) -> bool:
    cur = conn.cursor()
    cur.execute('SELECT pg_try_advisory_lock(%s)', [RESET_LOCK_ID])
    got = cur.fetchone()[0]
    if got:
        cur.execute('SELECT pg_advisory_unlock(%s)', [RESET_LOCK_ID])
    return got


class ResetLockTests(SimpleTestCase):
    databases = set()

    def test_a_second_reset_cannot_start_while_one_is_running_and_can_after(self):
        other = _admin_connection()
        try:
            with _ResetLock():
                self.assertFalse(_try_lock(other), 'a second reset could start during the first')
            self.assertTrue(_try_lock(other), 'the lock was not released')
        finally:
            other.close()

    def test_the_lock_is_released_even_when_the_reset_fails(self):
        other = _admin_connection()
        try:
            with self.assertRaises(RuntimeError):
                with _ResetLock():
                    raise RuntimeError('boom')
            self.assertTrue(_try_lock(other))
        finally:
            other.close()
