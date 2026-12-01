from unittest import mock

from django.core.management import call_command
from django.test import TestCase

from apps.schools.models import School, SchoolClass
from apps.students.models import Student
from apps.users.models import User


class SeedTests(TestCase):
    def seed(self):
        with mock.patch.dict('os.environ', {'ENVIRONMENT': 'demo'}):
            call_command('seed_demo_school')

    def test_seed_is_idempotent_and_complete(self):
        self.seed()
        counts = (School.objects.count(), User.objects.count(), Student.objects.count(), SchoolClass.objects.count())
        self.seed()
        self.assertEqual(counts, (School.objects.count(), User.objects.count(), Student.objects.count(), SchoolClass.objects.count()))
        roles = set(User.objects.values_list('role', flat=True))
        self.assertTrue({'CEO', 'SCHOOL_ADMIN', 'TEACHER', 'BURSAR', 'LIBRARIAN', 'STUDENT', 'PARENT'} <= roles)
        self.assertEqual(School.objects.get().education_category, 'secondary')

    def test_demo_school_has_its_apps_on_and_works_in_the_seeded_year(self):
        from apps.registry import api as registry_api
        self.seed()
        school = School.objects.get()
        for key in ('attendance', 'fees', 'grades'):
            self.assertTrue(registry_api.is_installed(school, key), key)
        self.assertEqual(school.settings.academic_year, '2026-2027')

    def test_demo_school_looks_alive(self):
        from apps.announcements.models import Announcement
        from apps.attendance.models import AttendanceRecord
        from apps.fees.models import Payment
        self.seed()
        self.assertGreater(Student.objects.count(), 40)
        self.assertGreater(Payment.objects.filter(status='confirmed').count(), 15)
        self.assertGreater(AttendanceRecord.objects.count(), 200)
        self.assertGreaterEqual(Announcement.objects.count(), 3)

    def test_demo_accounts_can_log_in_with_the_known_password(self):
        self.seed()
        user = User.objects.get(matricule='DEMO-ADMIN')
        self.assertTrue(user.check_password('Demo@Studio2026'))
