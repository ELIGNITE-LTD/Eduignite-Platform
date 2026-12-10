import base64

from rest_framework import status
from rest_framework.test import APITestCase

from apps.orders.models import Order
from apps.users.models import User


class FlyerQrAndOrderRequestTests(APITestCase):
    def setUp(self):
        self.founder = User.objects.create_user(
            matricule='EDUCEO2601',
            name='Founder CEO',
            email='founder.qr@example.com',
            role='CEO',
            password='password123',
        )

    def test_founder_can_generate_flyer_qr_code(self):
        self.client.force_authenticate(self.founder)
        response = self.client.get('/api/v1/orders/orders/flyer-qr/', {
            'url': 'https://eduignite.online/school-account-request?source=test-flyer',
        })

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['url'], 'https://eduignite.online/school-account-request?source=test-flyer')
        self.assertTrue(response.data['qr_data_url'].startswith('data:image/png;base64,'))

    def test_public_school_account_request_creates_order(self):
        response = self.client.post('/api/v1/orders/orders/', {
            'full_name': 'Principal Requester',
            'occupation': 'Principal',
            'school_name': 'Sample Bilingual High School',
            'whatsapp_number': '+237670000000',
            'email': 'principal@example.com',
            'region': 'Littoral',
            'division': 'Wouri',
            'sub_division': 'Douala III',
            'message': 'Request source: founder-flyer.',
        }, format='json')

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Order.objects.count(), 1)
        self.assertEqual(Order.objects.get().school_name, 'Sample Bilingual High School')


class FullSchoolRequestTests(APITestCase):
    URL = '/api/v1/orders/orders/'

    def base(self, **extra):
        data = {
            'full_name': 'Head Teacher', 'occupation': 'Principal',
            'school_name': 'Full Detail College', 'whatsapp_number': '+237670000001',
            'email': 'head@example.com', 'region': 'Centre', 'division': 'Mfoundi',
            'sub_division': 'Yaounde I',
        }
        data.update(extra)
        return data

    def test_all_school_details_are_stored(self):
        response = self.client.post(self.URL, self.base(
            principal_name='Mr Principal', education_category='secondary',
            subsystem='bilingual', school_type='technical', ownership='private',
            student_count=420, teacher_count=31, campuses=2, year_founded=2004,
            classes_offered='Form 1 to Upper Sixth', internet_access='unstable',
            preferred_language='fr', preferred_start='this_term',
            modules_interest=['Attendance', 'Fees, receipts & payments'],
        ), format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        order = Order.objects.get(school_name='Full Detail College')
        self.assertEqual(order.subsystem, 'bilingual')
        self.assertEqual(order.student_count, 420)
        self.assertEqual(order.modules_interest, ['Attendance', 'Fees, receipts & payments'])

    def test_old_style_request_still_accepted(self):
        response = self.client.post(self.URL, self.base(), format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_bad_choice_is_rejected(self):
        response = self.client.post(self.URL, self.base(subsystem='martian'), format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)


class GuidedRequestFlowTests(APITestCase):
    """The one-question-at-a-time request page and what the founder office sees of it."""

    URL = '/api/v1/orders/orders/'
    PDF = 'data:application/pdf;base64,' + base64.b64encode(b'%PDF-1.4 school authorisation').decode()

    def base(self, **extra):
        data = {
            'full_name': 'Ngono Marie', 'occupation': 'Principal',
            'school_name': 'Guided Flow College', 'whatsapp_number': '+237 670 000 002',
            'email': 'guided@example.com', 'region': 'Nord-Ouest', 'division': 'Mezam',
            'sub_division': 'Bamenda II', 'town': 'Bamenda', 'address': 'Up Station',
            'principal_name': 'Mr Principal', 'education_category': 'secondary',
            'subsystem': 'bilingual', 'internet_access': 'none', 'school_type': 'mixed',
            'sections': ['general', 'technical'], 'preferred_language': 'en',
        }
        data.update(extra)
        return data

    def test_answers_and_document_are_stored(self):
        response = self.client.post(self.URL, self.base(document=self.PDF, document_name='authorisation.pdf'), format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertNotIn('document', response.data)
        order = Order.objects.get(school_name='Guided Flow College')
        self.assertEqual(order.town, 'Bamenda')
        self.assertEqual(order.sections, ['general', 'technical'])
        self.assertEqual(order.document_type, 'application/pdf')
        self.assertEqual(order.document_name, 'authorisation.pdf')
        self.assertTrue(order.document_data.startswith('data:application/pdf;base64,'))

    def test_no_document_leaves_document_fields_empty(self):
        response = self.client.post(self.URL, self.base(document_name='ghost.pdf'), format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        order = Order.objects.get()
        self.assertEqual((order.document_name, order.document_type, order.document_data), ('', '', ''))

    def test_sections_must_belong_to_the_level(self):
        response = self.client.post(self.URL, self.base(education_category='basic', sections=['general']), format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('sections', response.data['errors'])
        ok = self.client.post(self.URL, self.base(education_category='basic', sections=['nursery'], school_type=''), format='json')
        self.assertEqual(ok.status_code, status.HTTP_201_CREATED, ok.data)

    def test_institution_type_is_for_higher_education_only(self):
        bad = self.client.post(self.URL, self.base(institution_type='university'), format='json')
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)
        good = self.client.post(self.URL, self.base(
            education_category='higher', institution_type='university', sections=[], school_type='',
        ), format='json')
        self.assertEqual(good.status_code, status.HTTP_201_CREATED, good.data)
        self.assertEqual(Order.objects.get().institution_type, 'university')

    def test_unsupported_document_type_is_refused(self):
        html = 'data:text/html;base64,' + base64.b64encode(b'<script>alert(1)</script>').decode()
        response = self.client.post(self.URL, self.base(document=html), format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('document', response.data['errors'])
        self.assertFalse(Order.objects.exists())

    def test_document_over_five_megabytes_is_refused(self):
        big = 'data:application/pdf;base64,' + base64.b64encode(b'0' * (5 * 1024 * 1024 + 1)).decode()
        response = self.client.post(self.URL, self.base(document=big), format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('document', response.data['errors'])

    def test_unreadable_document_is_refused(self):
        response = self.client.post(self.URL, self.base(document='data:application/pdf;base64,@@not base64@@'), format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_founder_list_shows_answers_and_detail_carries_the_document(self):
        self.client.post(self.URL, self.base(document=self.PDF, document_name='authorisation.pdf'), format='json')
        founder = User.objects.create_user(
            matricule='EDUCEO2602', name='Founder CEO', email='founder.list@example.com',
            role='CEO', password='password123',
        )
        self.client.force_authenticate(founder)
        listing = self.client.get(self.URL)
        self.assertEqual(listing.status_code, status.HTTP_200_OK, listing.data)
        rows = listing.data['results'] if isinstance(listing.data, dict) else listing.data
        row = rows[0]
        self.assertEqual(row['town'], 'Bamenda')
        self.assertEqual(row['sections'], ['general', 'technical'])
        self.assertEqual(row['occupation'], 'Principal')
        self.assertEqual(row['document_name'], 'authorisation.pdf')
        self.assertNotIn('document_data', row)
        detail = self.client.get(f"{self.URL}{row['id']}/")
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertTrue(detail.data['document_data'].startswith('data:application/pdf;base64,'))
