"""A stale or invalid token in the browser must never stop someone from signing in.

The public sign-in endpoints are open to everyone, but they used to run token authentication first, so a leftover expired
token made them answer "Given token not valid for any token type". They now ignore the Authorization header entirely.
Endpoints that REQUIRE sign-in must still reject bad tokens.
"""

from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.cache import cache
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

User = get_user_model()
PASSWORD = 'Str0ng-Passw0rd!'


class StaleTokenDoesNotBlockSignInTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user(
            matricule='STALE01', name='Stale Token', email='stale@example.org', role='TEACHER',
            password=PASSWORD, is_license_paid=True)
        expired = AccessToken.for_user(self.user)
        expired.set_exp(lifetime=-timedelta(minutes=5))
        self.bad_headers = {
            'garbage': 'Bearer this.is.not-a-token',
            'expired': f'Bearer {expired}',
            'wrong key': 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJ0b2tlbl90eXBlIjoiYWNjZXNzIiwiZXhwIjo5OTk5OTk5OTk5fQ.AAAA',
        }

    def test_login_works_with_any_stale_authorization_header(self):
        for label, header in self.bad_headers.items():
            r = self.client.post('/api/v1/auth/login/', {'matricule': 'STALE01', 'password': PASSWORD},
                                 format='json', HTTP_AUTHORIZATION=header)
            self.assertEqual(r.status_code, 200, f'{label}: {r.status_code} {r.content[:200]}')
            self.assertIn('access', r.json())

    def test_wrong_password_is_a_normal_login_error_not_a_token_error(self):
        r = self.client.post('/api/v1/auth/login/', {'matricule': 'STALE01', 'password': 'nope'},
                             format='json', HTTP_AUTHORIZATION=self.bad_headers['expired'])
        self.assertNotIn('not valid for any token type', r.content.decode())
        self.assertIn(r.status_code, (400, 401))

    def test_refresh_works_with_a_stale_access_token_attached(self):
        refresh = RefreshToken.for_user(self.user)
        r = self.client.post('/api/v1/auth/refresh/', {'refresh': str(refresh)}, format='json',
                             HTTP_AUTHORIZATION=self.bad_headers['expired'])
        self.assertEqual(r.status_code, 200, r.content[:200])

    def test_password_reset_request_works_with_a_stale_token_attached(self):
        r = self.client.post('/api/v1/auth/password-reset/', {'matricule': 'STALE01'}, format='json',
                             HTTP_AUTHORIZATION=self.bad_headers['garbage'])
        self.assertNotEqual(r.status_code, 401, r.content[:200])

    def test_endpoints_that_require_sign_in_still_reject_bad_tokens(self):
        for label, header in self.bad_headers.items():
            r = self.client.get('/api/v1/auth/me/', HTTP_AUTHORIZATION=header)
            self.assertEqual(r.status_code, 401, label)

    def test_a_valid_token_still_works_on_a_protected_endpoint(self):
        token = AccessToken.for_user(self.user)
        r = self.client.get('/api/v1/auth/me/', HTTP_AUTHORIZATION=f'Bearer {token}')
        self.assertEqual(r.status_code, 200)
