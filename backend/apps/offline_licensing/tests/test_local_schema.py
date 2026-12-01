from django.core.management import call_command
from django.test import SimpleTestCase


class LocalSchemaTests(SimpleTestCase):
    def test_committed_local_schema_matches_the_models(self):
        """The offline edition's schema is generated from the cloud models. Changing a model fails this until it is regenerated:
        python manage.py export_local_schema"""
        call_command('export_local_schema', '--check')
