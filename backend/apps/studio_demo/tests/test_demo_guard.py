"""The demo commands must refuse to run anywhere but a demo stack."""
from unittest import mock

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase

from apps.studio_demo.guard import demo_mode_enabled, require_demo_mode


class DemoGuardTests(SimpleTestCase):
    def test_refuses_without_demo_flag(self):
        for env in ({}, {'ENVIRONMENT': 'production'}, {'ENVIRONMENT': 'development'}, {'DEMO_MODE': '0'}):
            with self.assertRaises(CommandError):
                require_demo_mode(env)

    def test_accepts_demo_environment_or_flag(self):
        require_demo_mode({'ENVIRONMENT': 'demo'})
        require_demo_mode({'DEMO_MODE': '1'})
        self.assertTrue(demo_mode_enabled({'ENVIRONMENT': ' Demo '}))

    def test_refuses_a_production_database_host_even_in_demo_mode(self):
        with self.assertRaises(CommandError):
            require_demo_mode({'ENVIRONMENT': 'demo'}, db_host='db.eduignite.online')

    def test_seed_command_refuses_in_production(self):
        with mock.patch.dict('os.environ', {'ENVIRONMENT': 'production'}, clear=False):
            with mock.patch.dict('os.environ', {'DEMO_MODE': ''}):
                with self.assertRaises(CommandError):
                    call_command('seed_demo_school')

    def test_reset_command_refuses_in_production(self):
        with mock.patch.dict('os.environ', {'ENVIRONMENT': 'production', 'DEMO_MODE': ''}):
            with self.assertRaises(CommandError):
                call_command('reset_demo')
