"""The founders' "Create school account" button on a school account request."""

from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from rest_framework.test import APITestCase

from apps.orders.models import Order
from apps.schools.models import School, SchoolSettings

User = get_user_model()
SEND = 'core.email_service.send_transactional_email'


def _user(matricule, role, **extra):
    return User.objects.create_user(
        matricule=matricule, name=f'{role} {matricule}', email=f'{matricule.lower()}@gmail.com',
        role=role, password='Passw0rd!123', is_license_paid=True, **extra,
    )


def _order(**extra):
    data = dict(
        full_name='Grace Mbah', occupation='Principal', school_name='Government Bilingual High School Bonaberi',
        whatsapp_number='+237 670 00 00 01', email='gbhs.bonaberi@gmail.com', region='Littoral',
        division='Wouri', sub_division='Douala IV', town='Bonaberi', address='Rue des Ecoles',
        principal_name='Mrs Grace Mbah', education_category='secondary', subsystem='bilingual',
        sections=['general', 'technical'], preferred_language='en', year_founded=1998,
    )
    data.update(extra)
    return Order.objects.create(**data)


class CreateSchoolFromRequestTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.ceo = _user('CEO001', 'CEO')
        self.client.force_authenticate(self.ceo)

    def url(self, order, what='create-school'):
        return f'/api/v1/orders/orders/{order.pk}/{what}/'

    def create(self, order, data=None):
        with self.captureOnCommitCallbacks(execute=True):
            return self.client.post(self.url(order), data or {}, format='json')

    def test_draft_shows_what_will_be_created(self):
        order = _order()
        response = self.client.get(self.url(order, 'school-draft'))
        self.assertEqual(response.status_code, 200, response.content)
        draft = response.data['draft']
        self.assertFalse(response.data['already_created'])
        self.assertEqual(draft['name'], 'Government Bilingual High School Bonaberi')
        self.assertEqual(draft['short_name'], 'GBHSB')
        self.assertEqual(draft['principal'], 'Mrs Grace Mbah')
        self.assertEqual(draft['email'], 'gbhs.bonaberi@gmail.com')
        self.assertEqual(draft['phone'], '+237670000001')
        self.assertEqual(draft['school_type'], 'mixed')
        self.assertEqual(draft['subsystem'], 'bilingual')
        self.assertEqual(draft['region'], 'Littoral')
        self.assertEqual(draft['city_village'], 'Bonaberi')
        self.assertEqual(draft['status'], 'Pending')

    @patch(SEND, return_value=True)
    def test_creates_school_and_admin_from_request_and_emails_the_school(self, send):
        order = _order()
        response = self.create(order)
        self.assertEqual(response.status_code, 201, response.content)

        school = School.objects.get(name='Government Bilingual High School Bonaberi')
        self.assertEqual(school.pk, 'GBHSB')
        self.assertEqual(school.status, 'Pending')
        self.assertEqual(school.education_category, 'secondary')
        self.assertEqual(school.school_type, 'mixed')
        self.assertEqual(school.division, 'Wouri')
        self.assertEqual(school.sub_division, 'Douala IV')
        self.assertEqual(school.founded_year, 1998)
        self.assertTrue(school.matricule)

        admin = school.principal_user
        self.assertEqual(admin.role, 'SCHOOL_ADMIN')
        self.assertEqual(admin.email, 'gbhs.bonaberi@gmail.com')
        self.assertEqual(admin.matricule, school.matricule)
        self.assertEqual(admin.school_id, school.pk)
        # Not a password anyone knows: the administrator sets theirs on "Activate account".
        self.assertTrue(admin.check_password('!pending_activation'))

        order.refresh_from_db()
        self.assertEqual(order.school_id, school.pk)
        self.assertEqual(order.status, 'processed')
        self.assertEqual(order.processed_by, self.ceo)
        self.assertIn(school.matricule, order.notes)
        self.assertEqual(response.data['school']['matricule'], school.matricule)
        self.assertEqual(response.data['order']['school_matricule'], school.matricule)

        # The welcome email, with the matricule, to the school; the requester's
        # own "account ready" email is not sent twice to the same address.
        to = [c.kwargs['to_email'] for c in send.call_args_list]
        self.assertEqual(to.count('gbhs.bonaberi@gmail.com'), 1)
        welcome = next(c.kwargs for c in send.call_args_list if c.kwargs['to_email'] == 'gbhs.bonaberi@gmail.com')
        self.assertIn(school.matricule, welcome['html'])
        self.assertNotIn('Passw0rd', welcome['html'])

    @patch(SEND, return_value=True)
    def test_second_click_does_not_create_a_second_school(self, send):
        order = _order()
        self.assertEqual(self.create(order).status_code, 201)
        again = self.create(order)
        self.assertEqual(again.status_code, 409, again.content)
        self.assertEqual(again.data['school']['id'], 'GBHSB')
        self.assertEqual(School.objects.filter(name__startswith='Government Bilingual').count(), 1)
        draft = self.client.get(self.url(order, 'school-draft'))
        self.assertTrue(draft.data['already_created'])

    @patch(SEND, return_value=True)
    def test_founder_corrections_are_used(self, send):
        order = _order(email='requester@gmail.com')
        response = self.create(order, {
            'name': 'GBHS Bonaberi', 'short_name': 'gbhs-bon', 'principal': 'Dr Paul Ndi',
            'email': 'office@gbhsbonaberi.cm', 'phone': '+237699000000',
        })
        self.assertEqual(response.status_code, 201, response.content)
        school = School.objects.get(pk='GBHS-BON')
        self.assertEqual(school.name, 'GBHS Bonaberi')
        self.assertEqual(school.principal, 'Dr Paul Ndi')
        self.assertEqual(school.principal_user.email, 'office@gbhsbonaberi.cm')
        # The requester used another address: they are told separately, with the matricule.
        to = [c.kwargs['to_email'] for c in send.call_args_list]
        self.assertIn('office@gbhsbonaberi.cm', to)
        told = next(c.kwargs for c in send.call_args_list if c.kwargs['to_email'] == 'requester@gmail.com')
        self.assertIn(school.matricule, told['html'])

    @patch(SEND, return_value=True)
    def test_short_code_already_taken_gets_a_number(self, send):
        School.objects.create(id='GBHSB', name='Another School', short_name='GBHSB', principal='X',
                              location='Douala', email='other@gmail.com')
        order = _order()
        draft = self.client.get(self.url(order, 'school-draft')).data['draft']
        self.assertEqual(draft['short_name'], 'GBHSB-2')
        self.assertEqual(self.create(order).status_code, 201)
        self.assertTrue(School.objects.filter(pk='GBHSB-2').exists())

    @patch(SEND, return_value=True)
    def test_email_of_another_account_is_refused_and_nothing_is_created(self, send):
        User.objects.create_user(matricule='TCH01', name='Teacher', email='taken@gmail.com',
                                 role='TEACHER', password='Passw0rd!123')
        order = _order(email='taken@gmail.com')
        response = self.create(order)
        self.assertEqual(response.status_code, 400, response.content)
        self.assertIn('email', str(response.content))
        order.refresh_from_db()
        self.assertIsNone(order.school_id)
        self.assertEqual(order.status, 'pending')
        self.assertFalse(School.objects.filter(name=order.school_name).exists())

    @patch(SEND, return_value=True)
    def test_basic_school_keeps_its_kind(self, send):
        order = _order(school_name='Sunshine Nursery School', education_category='basic',
                       sections=['nursery'], subsystem='', preferred_language='fr', email='sunshine@gmail.com')
        self.assertEqual(self.create(order).status_code, 201)
        school = School.objects.get(name='Sunshine Nursery School')
        self.assertEqual(school.education_category, 'basic')
        self.assertEqual(school.subsystem, 'francophone')
        self.assertEqual(SchoolSettings.objects.get(school=school).sections, ['nursery'])

    def test_executive_without_the_schools_module_cannot_create(self):
        support = _user('SUP001', 'COO')
        support.allowed_modules = ['support']
        support.save(update_fields=['allowed_modules'])
        self.client.force_authenticate(support)
        order = _order()
        self.assertEqual(self.client.post(self.url(order), {}, format='json').status_code, 403)
        self.assertEqual(self.client.get(self.url(order, 'school-draft')).status_code, 403)
        self.assertFalse(School.objects.exists())

    def test_school_staff_cannot_create(self):
        principal = _user('SA001', 'SCHOOL_ADMIN')
        self.client.force_authenticate(principal)
        order = _order()
        self.assertIn(self.client.post(self.url(order), {}, format='json').status_code, (403, 404))
        self.assertFalse(School.objects.exists())


class OfficialNumbersFromRequestTests(APITestCase):
    """The request form's creation year, opening number and Matriculation No. reach the school."""

    def setUp(self):
        cache.clear()
        self.ceo = _user('CEO002', 'CEO')

    def test_public_form_accepts_the_official_numbers(self):
        payload = dict(
            full_name='Grace Mbah', occupation='Principal', school_name='GHS Kedjom Ketinguh',
            whatsapp_number='+237670000002', email='ghs.kedjom@gmail.com', region='Nord-Ouest',
            division='Mezam', sub_division='Tubah', education_category='secondary', subsystem='bilingual',
            year_founded=2003, opening_number='No. 676/A/501/MINEDUC/CAB of 24th August 2004',
            matriculation_number='JLIGSAD11/842/09',
        )
        response = self.client.post('/api/v1/orders/orders/', payload, format='json')
        self.assertEqual(response.status_code, 201, response.content)
        order = Order.objects.get(email='ghs.kedjom@gmail.com')
        self.assertEqual(order.matriculation_number, 'JLIGSAD11/842/09')
        self.assertEqual(order.year_founded, 2003)

    @patch(SEND, return_value=True)
    def test_created_school_carries_them(self, send):
        order = _order(opening_number='No. 1/A/2/MINESEC', matriculation_number='MAT/77')
        self.client.force_authenticate(self.ceo)
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(f'/api/v1/orders/orders/{order.pk}/create-school/', {}, format='json')
        self.assertEqual(response.status_code, 201, response.content)
        school = School.objects.get(pk=response.data['school']['id'] if 'school' in response.data else 'GBHSB')
        self.assertEqual((school.founded_year, school.opening_number, school.matriculation_number),
                         (1998, 'No. 1/A/2/MINESEC', 'MAT/77'))
