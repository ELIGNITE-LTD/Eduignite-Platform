"""Write the cloud API's real response SHAPES for the endpoints the Local Engine must match.

Skipped unless DUMP_API_CONTRACT names an output file, so it never runs in normal CI:

    DUMP_API_CONTRACT=apps/local-engine/contract/shapes.json python -m pytest apps/studio_demo/tests/test_dump_contract.py

It seeds the fake demo school, signs in as the demo principal and records, for each endpoint, the JSON shape (keys and value types,
with arrays described by their first item). The Local Engine's tests compare its own answers to these shapes, so the offline edition
cannot quietly drift from what the shared UI expects. Fake demo data only.
"""
import json
import os
from unittest import mock

from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

OUT = os.environ.get('DUMP_API_CONTRACT')

#: (name, method, path, body). Paths are relative to /api/v1. {school} is replaced by the demo school id.
ENDPOINTS = [
    ('auth_login', 'POST', '/auth/login/', {'matricule': 'DEMO-ADMIN', 'password': 'Demo@Studio2026'}),
    ('auth_me', 'GET', '/auth/me/', None),
    ('students_list', 'GET', '/students/students/', None),
    ('school_detail', 'GET', '/schools/schools/{school}/', None),
    ('school_classes', 'GET', '/schools/{school}/classes/', None),
    ('hierarchy_classes', 'GET', '/schools/hierarchy/classes/', None),
    ('hierarchy_sub_schools', 'GET', '/schools/hierarchy/sub-schools/', None),
    ('users_list', 'GET', '/users/', None),
    ('attendance_sessions', 'GET', '/attendance/sessions/', None),
    ('grades_subjects', 'GET', '/grades/subjects/', None),
    ('grades_grades', 'GET', '/grades/grades/', None),
    ('fees_structures', 'GET', '/fees/fee-structures/', None),
    ('fees_payments', 'GET', '/fees/payments/', None),
    ('announcements', 'GET', '/announcements/announcements/', None),
    ('school_settings', 'GET', '/schools/settings/', None),
    ('hierarchy_staff', 'GET', '/schools/hierarchy/staff/', None),
]


def shape(value, depth=0):
    if isinstance(value, dict):
        return {k: shape(v, depth + 1) for k, v in sorted(value.items())}
    if isinstance(value, list):
        return [shape(value[0], depth + 1)] if value else []
    if value is None:
        return 'null'
    if isinstance(value, bool):
        return 'boolean'
    if isinstance(value, (int, float)):
        return 'number'
    return 'string'


class DumpApiContract(TestCase):
    def test_dump(self):
        if not OUT:
            self.skipTest('DUMP_API_CONTRACT not set')
        with mock.patch.dict('os.environ', {'ENVIRONMENT': 'demo'}):
            call_command('seed_demo_school')
        from apps.schools.models import School
        school = School.objects.get().id
        client = APIClient()
        login = client.post('/api/v1/auth/login/', ENDPOINTS[0][3], format='json')
        self.assertEqual(login.status_code, 200, login.content[:300])
        body = login.json()
        token = body.get('access') or body.get('access_token') or (body.get('tokens') or {}).get('access')
        self.assertTrue(token, f'login answered {sorted(body)}')
        client.credentials(HTTP_AUTHORIZATION='Bearer ' + token)
        out = {}
        for name, method, path, body in ENDPOINTS:
            url = '/api/v1' + path.format(school=school)
            r = client.post(url, body, format='json') if method == 'POST' else client.get(url)
            entry = {'method': method, 'path': path, 'status': r.status_code}
            try:
                entry['shape'] = shape(r.json())
            except Exception:  # noqa: BLE001
                entry['shape'] = None
            out[name] = entry
        os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True)
        with open(OUT, 'w', encoding='utf-8') as fh:
            json.dump(out, fh, indent=1, sort_keys=True, ensure_ascii=False)
