"""Issuing a new password to someone who has lost theirs, without email.

- A principal resets a teacher (or bursar / librarian) of their own school, as
  they already could for students. A vice principal only within their section.
- The founders (CEO / CTO) reset a school's administrator accounts.

The new password is shown once, the person must choose their own at next
sign-in, every old session ends, and no email is sent.
"""
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from rest_framework.test import APITestCase

from apps.schools.models import School, SubSchool

User = get_user_model()

SEND = 'core.email_service.send_transactional_email'
ADMINS = '/api/v1/users/school-admin-accounts/'


def reset_url(user):
    return f'/api/v1/users/{user.id}/admin-reset-password/'


def make_school(code):
    return School.objects.create(
        id=code, name=f'{code} College', short_name=code, principal=f'{code} Principal', location='Buea',
        email=f'{code.lower()}@example.org', phone='237650000000', school_type='general', subsystem='anglophone',
    )


def make_user(matricule, role, school=None, **extra):
    return User.objects.create_user(
        matricule=matricule, name=f'{role.title()} {matricule}', email=f'{matricule.lower()}@example.org',
        role=role, school=school, password='OldPassword123!', is_license_paid=True, **extra,
    )


class Base(APITestCase):
    def setUp(self):
        cache.clear()
        self.school = make_school('SPR-A')
        self.other_school = make_school('SPR-B')
        self.principal = make_user('SPR-PRN', 'SCHOOL_ADMIN', self.school)
        self.teacher = make_user('SPR-TCH', 'TEACHER', self.school)
        self.bursar = make_user('SPR-BUR', 'BURSAR', self.school)
        self.other_teacher = make_user('SPR-TCH2', 'TEACHER', self.other_school)

    def tearDown(self):
        cache.clear()

    def reset(self, actor, target, payload=None):
        self.client.force_authenticate(actor)
        return self.client.post(reset_url(target), payload or {}, format='json')

    def login(self, matricule, password):
        self.client.force_authenticate(None)
        return self.client.post('/api/v1/auth/login/', {'matricule': matricule, 'password': password}, format='json')


class PrincipalResetsTeacherTests(Base):
    def test_teacher_gets_a_one_time_password_and_must_choose_their_own(self):
        with patch(SEND, return_value=True) as send:
            response = self.reset(self.principal, self.teacher)
        self.assertEqual(response.status_code, 200, response.data)
        send.assert_not_called()
        temporary = response.data['password']
        self.assertEqual(response.data['matricule'], 'SPR-TCH')
        self.assertIn(self.teacher.name, response.data['detail'])

        self.teacher.refresh_from_db()
        self.assertTrue(self.teacher.must_change_password)
        self.assertIsNotNone(self.teacher.sessions_valid_after)
        self.assertNotIn(temporary, self.teacher.password)
        self.assertEqual(self.login('SPR-TCH', 'OldPassword123!').status_code, 401)
        login = self.login('SPR-TCH', temporary)
        self.assertEqual(login.status_code, 200)
        self.assertTrue(login.data['user']['must_change_password'])

    def test_other_non_admin_staff_can_be_reset_too(self):
        self.assertEqual(self.reset(self.principal, self.bursar).status_code, 200)

    def test_principal_cannot_reset_another_schools_teacher(self):
        response = self.reset(self.principal, self.other_teacher)
        self.assertIn(response.status_code, (403, 404))
        self.other_teacher.refresh_from_db()
        self.assertTrue(self.other_teacher.check_password('OldPassword123!'))

    def test_principal_cannot_reset_an_administrator(self):
        vice = make_user('SPR-VP', 'SUB_ADMIN', self.school)
        other_principal = make_user('SPR-PRN2', 'SCHOOL_ADMIN', self.school)
        for target in (vice, other_principal):
            self.assertEqual(self.reset(self.principal, target).status_code, 403, target.role)
            target.refresh_from_db()
            self.assertTrue(target.check_password('OldPassword123!'))

    def test_teacher_cannot_reset_a_colleague(self):
        colleague = make_user('SPR-TCH3', 'TEACHER', self.school)
        self.assertEqual(self.reset(self.teacher, colleague).status_code, 403)

    def test_vice_principal_only_within_their_section(self):
        mine = SubSchool.objects.create(school=self.school, name='English Section')
        theirs = SubSchool.objects.create(school=self.school, name='French Section')
        vice = make_user('SPR-VP2', 'SUB_ADMIN', self.school, sub_school=mine)
        in_section = make_user('SPR-TCH4', 'TEACHER', self.school, sub_school=mine)
        outside = make_user('SPR-TCH5', 'TEACHER', self.school, sub_school=theirs)
        self.assertEqual(self.reset(vice, in_section).status_code, 200)
        self.assertIn(self.reset(vice, outside).status_code, (403, 404))
        outside.refresh_from_db()
        self.assertTrue(outside.check_password('OldPassword123!'))


class FounderResetsSchoolAdminTests(Base):
    def setUp(self):
        super().setUp()
        self.ceo = make_user('SPR-CEO', 'CEO')
        self.cto = make_user('SPR-CTO', 'CTO')
        self.coo = make_user('SPR-COO', 'COO')
        self.vice = make_user('SPR-VP3', 'SUB_ADMIN', self.school)

    def test_founders_reset_principal_and_vice_principal(self):
        for founder, target in ((self.ceo, self.principal), (self.cto, self.vice)):
            with patch(SEND, return_value=True) as send:
                response = self.reset(founder, target)
            self.assertEqual(response.status_code, 200, response.data)
            send.assert_not_called()
            target.refresh_from_db()
            self.assertTrue(target.must_change_password)
            self.assertIsNotNone(target.sessions_valid_after)
            login = self.login(target.matricule, response.data['password'])
            self.assertEqual(login.status_code, 200)

    def test_founders_reset_only_school_administrators(self):
        for target in (self.teacher, self.coo):
            response = self.reset(self.ceo, target)
            self.assertEqual(response.status_code, 403, target.role)
            target.refresh_from_db()
            self.assertTrue(target.check_password('OldPassword123!'))

    def test_other_executives_cannot_reset_a_school_admin(self):
        response = self.reset(self.coo, self.principal)
        self.assertEqual(response.status_code, 403)
        self.principal.refresh_from_db()
        self.assertTrue(self.principal.check_password('OldPassword123!'))

    def test_founders_list_a_schools_admin_accounts(self):
        twin = make_user('SPR-TWIN', 'SCHOOL_ADMIN', self.school, is_teacher_twin=True)
        self.client.force_authenticate(self.ceo)
        response = self.client.get(ADMINS, {'school_id': self.school.id})
        self.assertEqual(response.status_code, 200)
        rows = response.data['results']
        self.assertEqual({r['matricule'] for r in rows}, {'SPR-PRN', 'SPR-VP3'})
        self.assertNotIn(twin.matricule, str(rows))
        principal_row = next(r for r in rows if r['matricule'] == 'SPR-PRN')
        self.assertEqual(principal_row['role_label'], 'Principal')
        self.assertNotIn('password', principal_row)
        self.assertEqual(self.client.get(ADMINS).status_code, 400)

    def test_only_founders_can_list_admin_accounts(self):
        for user in (self.coo, self.principal, self.teacher):
            self.client.force_authenticate(user)
            self.assertEqual(self.client.get(ADMINS, {'school_id': self.school.id}).status_code, 403, user.role)
