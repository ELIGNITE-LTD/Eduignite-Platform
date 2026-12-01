"""Pay links: a public, login-free way to pay what a pupil owes.

Fapshi is never called; ``fapshi.direct_pay`` / ``payment_status`` are patched.
"""

from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.fees import paylinks
from apps.fees.models import FeeStructure, GatewayTransaction, PayLink, Payment
from apps.schools.models import School, SchoolClass, SubSchool
from apps.students import api as students_api

User = get_user_model()

CREATE = '/api/v1/fees/pay-links/'
GW = dict(FAPSHI_API_USER='u', FAPSHI_API_KEY='k', FAPSHI_WEBHOOK_SECRET='s',
          FAPSHI_BASE_URL='https://sandbox.fapshi.com')


def make_school(sid):
    return School.objects.create(
        id=sid, name=f'School {sid}', short_name=sid, principal='P', location='Buea',
        email=f'{sid.lower()}@example.org', phone='237650000000',
        school_type='general', subsystem='anglophone', education_category='basic',
    )


def fapshi_says(status='SUCCESSFUL', amount=10000, trans='TRANS-1'):
    return {'transId': trans, 'status': status, 'amount': amount, 'medium': 'mobile money'}


@override_settings(**GW)
class PayLinkTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.school = make_school('PL-A')
        cls.other = make_school('PL-B')
        cls.admin = User.objects.create_user(
            matricule='ADM-PL', name='Head', email='adm-pl@example.org', role='SCHOOL_ADMIN',
            school=cls.school, password='password123', is_license_paid=True)
        cls.bursar = User.objects.create_user(
            matricule='BUR-PL', name='Bursar', email='bur-pl@example.org', role='BURSAR',
            school=cls.school, password='password123', is_license_paid=True)
        cls.other_bursar = User.objects.create_user(
            matricule='BUR-PLB', name='Other Bursar', email='bur-plb@example.org', role='BURSAR',
            school=cls.other, password='password123', is_license_paid=True)
        section = SubSchool.objects.filter(school=cls.school).first() or SubSchool.objects.create(
            school=cls.school, name='Primary')
        cls.klass = SchoolClass.objects.create(school=cls.school, name='Class 6', sub_school=section)
        cls.pupil = students_api.create_pupil_from_admission(
            requested_by=cls.admin, name='Ngu Amina', school_class=cls.klass,
            guardian_name='Mama Ngu', guardian_phone='237670000001', guardian_email='mama-pl@example.org')
        cls.fee = FeeStructure.objects.create(
            school=cls.school, name='Tuition', amount=Decimal('30000'), academic_year='2026-2027',
            school_class=cls.klass)
        cls.fee2 = FeeStructure.objects.create(
            school=cls.school, name='PTA levy', amount=Decimal('2000'), academic_year='2026-2027',
            school_class=cls.klass)
        cls.parent = User.objects.create_user(
            matricule='PAR-PL', name='Mama Ngu', email='mama2-pl@example.org', role='PARENT',
            school=cls.school, password='password123')
        from apps.students.parent_accounts import sync_parent_student_relationship
        sync_parent_student_relationship(student=cls.pupil, parent=cls.parent)
        cls.stranger = User.objects.create_user(
            matricule='PAR-X', name='Stranger', email='x-pl@example.org', role='PARENT',
            school=cls.school, password='password123')

    def setUp(self):
        cache.clear()

    # ---- helpers ----
    def make_link(self, **kw):
        self.client.force_authenticate(self.bursar)
        r = self.client.post(CREATE, {'student_id': str(self.pupil.id), **kw}, format='json')
        self.client.force_authenticate(None)
        return r

    def token(self, r):
        return r.data['url'].rsplit('/', 1)[-1]

    def pay(self, token, amount, phone='677123456', **kw):
        return self.client.post(f'{CREATE}{token}/pay/', {'phone': phone, 'amount': amount, **kw}, format='json')

    # ---- creation / reuse / permissions ----
    def test_create_returns_contract_and_reuses(self):
        r = self.make_link()
        self.assertEqual(r.status_code, 201, r.data)
        self.assertTrue(r.data['url'].startswith('https://eduignite.online/pay/'))
        self.assertEqual(r.data['amount_due'], 32000)
        self.assertEqual(r.data['currency'], 'XAF')
        self.assertEqual(r.data['student_name'], 'Ngu Amina')
        r2 = self.make_link()
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(r2.data['url'], r.data['url'])
        self.assertEqual(PayLink.objects.count(), 1)

    @override_settings(PAY_LINK_BASE_URL='https://example.test/')
    def test_base_url_setting(self):
        self.assertTrue(self.make_link().data['url'].startswith('https://example.test/pay/'))

    def test_token_is_long_and_random(self):
        a = self.token(self.make_link())
        self.assertGreaterEqual(len(a), 32)
        b = self.make_link(renew=True)
        self.assertNotEqual(a, self.token(b))

    def test_permissions_and_school_isolation(self):
        body = {'student_id': str(self.pupil.id)}
        self.assertEqual(self.client.post(CREATE, body, format='json').status_code, 401)
        self.client.force_authenticate(self.other_bursar)
        self.assertEqual(self.client.post(CREATE, body, format='json').status_code, 404)
        self.client.force_authenticate(self.stranger)
        self.assertEqual(self.client.post(CREATE, body, format='json').status_code, 404)
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.post(CREATE, body, format='json').status_code, 201)
        self.client.force_authenticate(self.bursar)
        self.assertEqual(self.client.post(CREATE, {'student_id': 'not-a-uuid'}, format='json').status_code, 404)
        self.assertEqual(PayLink.objects.count(), 1)

    def test_guardian_may_get_link(self):
        self.client.force_authenticate(self.parent)
        self.assertEqual(self.client.post(CREATE, {'student_id': str(self.pupil.id)}, format='json').status_code, 201)

    def test_renew_only_for_staff_and_revoke(self):
        self.make_link()
        self.client.force_authenticate(self.other_bursar)
        self.assertEqual(self.client.post(f'{CREATE}revoke/', {'student_id': str(self.pupil.id)}, format='json').status_code, 404)
        self.client.force_authenticate(self.bursar)
        self.assertEqual(self.client.post(f'{CREATE}revoke/', {'student_id': str(self.pupil.id)}, format='json').data['revoked'], 1)

    # ---- public payload ----
    def test_public_payload_has_only_allowed_data(self):
        token = self.token(self.make_link())
        r = self.client.get(f'{CREATE}{token}/')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(set(r.data), {
            'school_name', 'school_logo', 'student_name', 'class_name', 'items', 'amount_due',
            'currency', 'expires_at', 'language_hint', 'min_amount'})
        self.assertEqual(r.data['amount_due'], 32000)
        self.assertEqual(r.data['class_name'], 'Class 6')
        self.assertEqual(r.data['language_hint'], 'en')
        text = str(r.data)
        for secret in ('mama-pl', '670000001', 'Mama', '@'):
            self.assertNotIn(secret, text)

    def test_unknown_expired_revoked_links_show_no_data(self):
        self.assertEqual(self.client.get(f'{CREATE}{"a" * 32}/').status_code, 404)
        self.assertEqual(self.client.get(f'{CREATE}short/').status_code, 404)
        token = self.token(self.make_link())
        PayLink.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
        r = self.client.get(f'{CREATE}{token}/')
        self.assertEqual((r.status_code, r.data), (410, {'state': 'expired'}))
        PayLink.objects.update(expires_at=timezone.now() + timedelta(days=1), revoked_at=timezone.now())
        r = self.client.get(f'{CREATE}{token}/')
        self.assertEqual((r.status_code, r.data), (410, {'state': 'revoked'}))
        self.assertEqual(self.pay(token, 1000).status_code, 410)

    def test_default_expiry_30_days(self):
        link = PayLink.objects.get(token=self.token(self.make_link()))
        self.assertAlmostEqual((link.expires_at - timezone.now()).days, 29, delta=1)

    def test_renew_revokes_old(self):
        old = self.token(self.make_link())
        new = self.token(self.make_link(renew=True))
        self.assertEqual(self.client.get(f'{CREATE}{old}/').status_code, 410)
        self.assertEqual(self.client.get(f'{CREATE}{new}/').status_code, 200)

    def test_live_balance_and_nothing_to_pay(self):
        token = self.token(self.make_link())
        Payment.objects.create(school=self.school, student=self.pupil, fee_structure=self.fee,
                               amount=Decimal('30000'), payment_method='cash', status='confirmed',
                               payment_date=timezone.localdate())
        self.assertEqual(self.client.get(f'{CREATE}{token}/').data['amount_due'], 2000)
        Payment.objects.create(school=self.school, student=self.pupil, fee_structure=self.fee2,
                               amount=Decimal('2000'), payment_method='cash', status='confirmed',
                               payment_date=timezone.localdate())
        r = self.client.get(f'{CREATE}{token}/')
        self.assertEqual((r.data['amount_due'], r.data['items']), (0, []))
        self.assertEqual(self.pay(token, 1000).data['code'], 'nothing_to_pay')

    # ---- paying ----
    @patch('apps.fees.fapshi.direct_pay', return_value={'transId': 'TRANS-1'})
    def test_amount_rules(self, direct):
        token = self.token(self.make_link())

        def pay(*a, **k):
            cache.clear()  # the per-link throttle is tested separately
            return self.pay(*a, **k)

        self.assertEqual(pay(token, 32001).data['code'], 'amount_exceeds_due')
        self.assertEqual(pay(token, 499).data['code'], 'amount_too_small')
        self.assertEqual(pay(token, '1000.5').data['code'], 'invalid_amount')
        self.assertEqual(pay(token, -5).data['code'], 'invalid_amount')
        self.assertEqual(pay(token, 'abc').data['code'], 'invalid_amount')
        self.assertEqual(pay(token, 5000, phone='12345').data['code'], 'invalid_phone')
        direct.assert_not_called()
        r = pay(token, 500)
        self.assertEqual(r.status_code, 201, r.data)
        direct.assert_called_once()

    @override_settings(PAY_LINK_MIN_AMOUNT=2000)
    @patch('apps.fees.fapshi.direct_pay', return_value={'transId': 'TRANS-1'})
    def test_minimum_is_configurable(self, direct):
        token = self.token(self.make_link())
        self.assertEqual(self.pay(token, 1999).data['code'], 'amount_too_small')

    @patch('apps.fees.fapshi.direct_pay', return_value={'transId': 'TRANS-1'})
    def test_idempotent_pay_and_single_in_flight(self, direct):
        token = self.token(self.make_link())
        a = self.pay(token, 5000)
        b = self.pay(token, 5000, phone='+237 677 12 34 56')
        self.assertEqual(a.status_code, 201)
        self.assertEqual(b.status_code, 200)
        self.assertEqual(a.data['transaction'], b.data['transaction'])
        self.assertTrue(b.data['already_started'])
        self.assertEqual(direct.call_count, 1)
        self.assertEqual(GatewayTransaction.objects.count(), 1)
        c = self.pay(token, 6000)
        self.assertEqual((c.status_code, c.data['code']), (409, 'payment_in_progress'))
        self.assertEqual(direct.call_count, 1)

    @patch('apps.fees.fapshi.direct_pay')
    def test_gateway_failure_is_plain_and_recorded(self, direct):
        from apps.fees.fapshi import FapshiError
        direct.side_effect = FapshiError('secret upstream detail')
        token = self.token(self.make_link())
        r = self.pay(token, 5000)
        self.assertEqual((r.status_code, r.data['code']), (502, 'gateway_error'))
        self.assertNotIn('secret', str(r.data))
        self.assertEqual(GatewayTransaction.objects.get().status, 'FAILED')
        # not blocked afterwards
        direct.side_effect = None
        direct.return_value = {'transId': 'T2'}
        self.assertEqual(self.pay(token, 5000).status_code, 201)

    @patch('apps.fees.fapshi.direct_pay', return_value={'transId': 'TRANS-1'})
    @patch('apps.fees.fapshi.payment_status')
    def test_success_creates_standard_records_and_receipt(self, status, direct):
        token = self.token(self.make_link())
        r = self.pay(token, 31000, payer_name='Uncle Joe')
        txn_id = r.data['transaction']
        txn = GatewayTransaction.objects.get(transaction_id=txn_id)
        self.assertEqual((txn.purpose, txn.student_id, txn.pay_link.token), ('school_fees', self.pupil.id, token))

        status.return_value = fapshi_says('PENDING', 31000)
        s = self.client.get(f'{CREATE}{token}/status/{txn_id}/')
        self.assertEqual(s.data['status'], 'pending')

        cache.clear()
        status.return_value = fapshi_says('SUCCESSFUL', 31000)
        s = self.client.get(f'{CREATE}{token}/status/{txn_id}/')
        self.assertEqual(s.data['status'], 'success', s.data)
        self.assertTrue(s.data['receipt']['receipt_number'].startswith('REC-'))
        self.assertIn('/verify/receipt/', s.data['receipt']['verify_url'])
        self.assertEqual(sum(x['amount'] for x in s.data['receipts']), 31000)
        # Same records as the usual gateway path.
        txn.refresh_from_db()
        self.assertTrue(txn.processed)
        self.assertEqual(txn.payment.status, 'confirmed')
        self.assertEqual(txn.payment.source, 'pay_link')
        self.assertEqual(txn.payment.student_id, self.pupil.id)
        self.assertTrue(hasattr(txn.payment, 'invoice'))
        self.assertEqual(Payment.objects.filter(source='pay_link').count(), 2)  # spans two fees
        self.assertEqual(sum(p.amount for p in Payment.objects.filter(source='pay_link')), Decimal('31000'))
        # Live balance dropped; polling again does not duplicate.
        self.client.get(f'{CREATE}{token}/status/{txn_id}/')
        self.assertEqual(Payment.objects.filter(source='pay_link').count(), 2)
        self.assertEqual(self.client.get(f'{CREATE}{token}/').data['amount_due'], 1000)

    @patch('apps.fees.fapshi.direct_pay', return_value={'transId': 'TRANS-1'})
    @patch('apps.fees.fapshi.payment_status')
    def test_webhook_reconciliation_still_works(self, status, direct):
        token = self.token(self.make_link())
        txn_id = self.pay(token, 5000).data['transaction']
        status.return_value = fapshi_says('SUCCESSFUL', 5000)
        r = self.client.post('/api/v1/fees/fapshi/webhook/', {'transId': 'TRANS-1'}, format='json',
                             headers={'x-wh-secret': 's'})
        self.assertEqual(r.status_code, 200)
        txn = GatewayTransaction.objects.get(transaction_id=txn_id)
        self.assertTrue(txn.processed)
        self.assertEqual(txn.payment.source, 'pay_link')
        self.client.post('/api/v1/fees/fapshi/webhook/', {'transId': 'TRANS-1'}, format='json',
                         headers={'x-wh-secret': 's'})
        self.assertEqual(Payment.objects.filter(source='pay_link').count(), 2)  # PTA 2000 + tuition 3000

    @patch('apps.fees.fapshi.direct_pay', return_value={'transId': 'TRANS-1'})
    @patch('apps.fees.fapshi.payment_status')
    def test_failure_and_short_payment(self, status, direct):
        token = self.token(self.make_link())
        txn_id = self.pay(token, 5000).data['transaction']
        status.return_value = fapshi_says('SUCCESSFUL', 100)  # short: never credited
        self.assertEqual(self.client.get(f'{CREATE}{token}/status/{txn_id}/').data['status'], 'pending')
        self.assertEqual(Payment.objects.count(), 0)
        cache.clear()
        status.return_value = fapshi_says('FAILED', 5000)
        s = self.client.get(f'{CREATE}{token}/status/{txn_id}/')
        self.assertEqual(s.data['status'], 'failed')
        self.assertIn('No money was taken', s.data['reason'])

    @patch('apps.fees.fapshi.direct_pay', return_value={'transId': 'TRANS-1'})
    def test_status_only_for_own_link(self, direct):
        token = self.token(self.make_link())
        txn_id = self.pay(token, 5000).data['transaction']
        other = PayLink.objects.create(school=self.school, student=self.pupil,
                                       expires_at=timezone.now() + timedelta(days=1))
        self.assertEqual(self.client.get(f'{CREATE}{other.token}/status/{txn_id}/').status_code, 404)

    @patch('apps.fees.fapshi.direct_pay', return_value={'transId': 'TRANS-1'})
    def test_pay_throttle_per_token(self, direct):
        token = self.token(self.make_link())
        codes = [self.pay(token, 99999).status_code for _ in range(8)]
        self.assertIn(429, codes)

    def test_read_throttle_per_ip(self):
        token = self.token(self.make_link())
        codes = [self.client.get(f'{CREATE}{token}/').status_code for _ in range(70)]
        self.assertIn(429, codes)

    def test_no_gateway_configured(self):
        token = self.token(self.make_link())
        with override_settings(FAPSHI_API_USER='', FAPSHI_API_KEY=''):
            self.assertEqual(self.pay(token, 5000).status_code, 503)

    def test_payment_from_other_paths_unchanged(self):
        txn = GatewayTransaction.objects.create(
            purpose='platform_charge', school=self.school, amount=Decimal('1000'), phone_number='677123456',
            transaction_id='EI-X', provider_transaction_id='P', beneficiary=self.admin)
        from apps.fees.processing import apply_successful_transaction
        p = apply_successful_transaction(txn)
        self.assertEqual((p.source, p.fee_structure_id, p.amount), ('', None, Decimal('1000')))


class HelperTests(APITestCase):
    def test_phone(self):
        self.assertEqual(paylinks.normalize_cameroon_phone('+237 677 12 34 56'), '677123456')
        self.assertEqual(paylinks.normalize_cameroon_phone('677123456'), '677123456')
        for bad in ('', '12345', '+33612345678', 'abc', '0677123456'):
            with self.assertRaises(paylinks.PayLinkError):
                paylinks.normalize_cameroon_phone(bad)

    def test_masks(self):
        self.assertEqual(paylinks.mask_phone('677123456'), '67***56')
        self.assertNotIn('1234', paylinks.mask_phone('677123456'))
        self.assertEqual(paylinks.mask_token('abcdefgh'), 'abcd...')

    def test_amount_and_name(self):
        self.assertEqual(paylinks.parse_amount('1 500'), Decimal('1500'))
        for bad in (None, '', True, '0', '1.5', 'NaN', 'x'):
            with self.assertRaises(paylinks.PayLinkError):
                paylinks.parse_amount(bad)
        self.assertEqual(paylinks.clean_payer_name('  A<b>  B\n'), 'Ab B')
