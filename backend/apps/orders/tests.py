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
