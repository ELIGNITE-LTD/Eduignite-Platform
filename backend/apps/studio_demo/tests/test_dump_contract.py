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
    ('registry_my_apps', 'GET', '/registry/my-apps/', None),
    ('platform_settings', 'GET', '/platform/settings/', None),
    ('platform_events', 'GET', '/platform/events/', None),
    ('community_blogs', 'GET', '/community/blogs/', None),
    ('community_testimonials', 'GET', '/community/testimonials/', None),
    ('ai_credits', 'GET', '/ai/credits/', None),
    ('notifications', 'GET', '/notifications/notifications/', None),
    ('notifications_unread', 'GET', '/notifications/notifications/unread_count/', None),
    ('surveys', 'GET', '/surveys/', None),
    ('staff_remarks', 'GET', '/staff-remarks/remarks/', None),
    ('staff_remarks_mine', 'GET', '/staff-remarks/remarks/my_remarks/', None),
    ('sub_schools_of_school', 'GET', '/schools/{school}/sub-schools/', None),
    ('config_cameroon', 'GET', '/config/cameroon/', None),
    ('hierarchy_subjects', 'GET', '/schools/hierarchy/subjects/', None),
    ('hierarchy_sub_admins', 'GET', '/schools/hierarchy/sub-admins/', None),
    ('school_settings_detail', 'GET', '/schools/settings/{school}/', None),
    ('secondary_setup_summary', 'GET', '/schools/hierarchy/secondary-setup-summary/', None),
    ('announcement_audiences', 'GET', '/announcements/announcements/audiences/', None),
    ('my_announcements', 'GET', '/announcements/announcements/my_announcements/', None),
    ('platform_fees', 'GET', '/platform/fees/', None),
    ('schools_list', 'GET', '/schools/schools/', None),
    ('student_detail', 'GET', '/students/students/{student}/', None),
    ('students_create', 'POST', '/students/students/', {'name': 'Contract Pupil', 'student_class': 'Form 1', 'gender': 'female', 'guardian_name': 'Guardian One', 'guardian_phone': '+237690000001', 'create_parent_account': True, 'parent_name': 'Parent One'}),
    ('student_update', 'PATCH', '/students/students/{student}/', {'guardian_name': 'Guardian Two'}),
    ('school_my_school', 'GET', '/schools/schools/my_school/', None),
    ('students_registry_summary', 'GET', '/students/students/registry_summary/', None),
    ('students_honour_roll', 'GET', '/students/students/honour_roll/', None),
    ('students_class_list', 'GET', '/students/students/class_list/', None),
    ('users_by_school', 'GET', '/users/by_school/', None),
    ('attendance_records', 'GET', '/attendance/records/', None),
    ('attendance_records_summary', 'GET', '/attendance/records/summary/', None),
    ('fees_student_school_fees', 'GET', '/fees/student-school-fees/', None),
    ('fees_student_school_fees_summary', 'GET', '/fees/student-school-fees/summary/', None),
    ('grades_sequences', 'GET', '/grades/sequences/', None),
    ('orders_my_referral', 'GET', '/orders/orders/my-referral/', None),
]


#: Endpoints whose whole answer (not just its shape) is shipped to the Local Engine as a static body: school-independent settings and
#: catalogues that the offline edition serves as they are (with small adjustments in code). Fake demo data only.
STATIC = ['config_cameroon', 'registry_my_apps', 'platform_settings', 'announcement_audiences', 'ai_credits']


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
        from apps.students.models import Student
        student = str(Student.objects.filter(school_id=school).order_by('name').first().id)
        client = APIClient()
        login = client.post('/api/v1/auth/login/', ENDPOINTS[0][3], format='json')
        self.assertEqual(login.status_code, 200, login.content[:300])
        body = login.json()
        token = body.get('access') or body.get('access_token') or (body.get('tokens') or {}).get('access')
        self.assertTrue(token, f'login answered {sorted(body)}')
        client.credentials(HTTP_AUTHORIZATION='Bearer ' + token)
        out = {}
        for name, method, path, body in ENDPOINTS:
            url = '/api/v1' + path.format(school=school, student=student)
            if method == 'POST':
                r = client.post(url, body, format='json')
            elif method == 'PATCH':
                r = client.patch(url, body, format='json')
            else:
                r = client.get(url)
            entry = {'method': method, 'path': path, 'status': r.status_code}
            try:
                entry['shape'] = shape(r.json())
                if name in STATIC:
                    static_dir = os.path.join(os.path.dirname(OUT), 'static')
                    os.makedirs(static_dir, exist_ok=True)
                    with open(os.path.join(static_dir, f'{name}.json'), 'w', encoding='utf-8') as fh:
                        json.dump(r.json(), fh, indent=1, sort_keys=True, ensure_ascii=False)
            except Exception:  # noqa: BLE001
                entry['shape'] = None
            out[name] = entry
        os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True)
        with open(OUT, 'w', encoding='utf-8') as fh:
            json.dump(out, fh, indent=1, sort_keys=True, ensure_ascii=False)
