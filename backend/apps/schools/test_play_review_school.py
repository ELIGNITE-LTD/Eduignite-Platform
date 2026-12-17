"""The Google Play review school (backend/deploy/play_review_school.py): built on the live site for Google's reviewers,
with reviewer accounts the owner activates in the app, hidden from everything public, emailing nobody."""

import contextlib
import io
from pathlib import Path

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core import mail
from django.core.cache import cache
from django.urls import reverse
from rest_framework.test import APITestCase

from apps.grades.models import Grade
from apps.schools.demo import PLAY_REVIEW_SCHOOL_ID
from apps.schools.models import School
from apps.schools.public_profile import live_schools
from apps.students.models import ParentStudentLink, Student

SCRIPT = Path(settings.BASE_DIR) / 'deploy' / 'play_review_school.py'
ROLES = ('SCHOOL_ADMIN', 'TEACHER', 'PARENT', 'STUDENT')
User = get_user_model()


class PlayReviewSchoolTests(APITestCase):
    def run_script(self, dry):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            exec(compile(SCRIPT.read_text(encoding='utf-8'), str(SCRIPT), 'exec'), {'DRY': dry, '__name__': 'play_review'})
        return out.getvalue()

    def reviewers(self):
        return {u.role: u for u in User.objects.filter(school_id=PLAY_REVIEW_SCHOOL_ID, matricule__startswith='PLAY-')
                if u.role in ROLES and u.matricule.split('-')[1] in ('ADMIN', 'TEACHER', 'PARENT', 'STUDENT')}

    def test_preview_writes_nothing(self):
        out = self.run_script(dry=True)
        self.assertIn('PREVIEW', out)
        self.assertFalse(School.objects.filter(pk=PLAY_REVIEW_SCHOOL_ID).exists())
        self.assertFalse(User.objects.filter(matricule__startswith='PLAY-').exists())

    def test_builds_the_school_with_reviewer_accounts_that_have_no_password(self):
        out = self.run_script(dry=False)
        school = School.objects.get(pk=PLAY_REVIEW_SCHOOL_ID)
        self.assertEqual(school.status, 'Active')
        reviewers = self.reviewers()
        self.assertEqual(set(reviewers), set(ROLES))
        for user in reviewers.values():
            self.assertFalse(user.has_usable_password(), user.role)
            self.assertTrue(user.is_active and user.is_license_paid)
            self.assertTrue(user.email.endswith('.eduignite.local'))
            self.assertIn(user.matricule, out)
        self.assertEqual(school.principal_user, reviewers['SCHOOL_ADMIN'])
        self.assertGreater(Student.objects.filter(school=school).count(), 20)
        self.assertTrue(Student.objects.filter(user=reviewers['STUDENT']).exists())
        self.assertTrue(ParentStudentLink.objects.filter(parent=reviewers['PARENT'], student__user=reviewers['STUDENT']).exists())
        self.assertTrue(Grade.objects.filter(student__user=reviewers['STUDENT']).exists())
        self.assertEqual(len(mail.outbox), 0)
        self.assertNotIn('password:', out.lower())

    def test_running_again_adds_nothing_and_keeps_the_same_accounts(self):
        self.run_script(dry=False)
        first = {role: u.matricule for role, u in self.reviewers().items()}
        users, grades = User.objects.count(), Grade.objects.count()
        self.run_script(dry=False)
        self.assertEqual({role: u.matricule for role, u in self.reviewers().items()}, first)
        self.assertEqual((User.objects.count(), Grade.objects.count()), (users, grades))

    def test_hidden_from_the_public_directory_and_headline_numbers(self):
        cache.clear()
        before = self.client.get(reverse('platform:public-stats')).json()
        self.run_script(dry=False)
        cache.clear()
        after = self.client.get(reverse('platform:public-stats')).json()
        self.assertFalse(live_schools().filter(pk=PLAY_REVIEW_SCHOOL_ID).exists())
        data_before, data_after = before.get('data', before), after.get('data', after)
        for key in ('schools', 'students', 'teachers', 'users'):
            self.assertEqual(data_after[key], data_before[key], key)

    def test_owner_activates_each_account_and_a_rerun_never_resets_it(self):
        self.run_script(dry=False)
        url = reverse('authentication:activate-account')
        for role, user in self.reviewers().items():
            response = self.client.post(url, {
                'matricule': user.matricule, 'new_password': 'Play!Review2026x', 'confirm_password': 'Play!Review2026x',
            }, format='json')
            self.assertEqual(response.status_code, 200, (role, response.content[:300]))
        self.run_script(dry=False)
        for role, user in self.reviewers().items():
            self.assertTrue(user.check_password('Play!Review2026x'), role)
