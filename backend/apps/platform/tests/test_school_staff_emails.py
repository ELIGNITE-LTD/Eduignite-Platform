"""School and staff welcome emails: mistyped addresses are refused and never emailed, and the one-off resend
(backend/deploy/resend_welcomes.py) reaches exactly the schools and staff who never acted on their welcome email."""

import contextlib
import io
from unittest import mock

from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.platform import runtime_config
from apps.platform.models import FailedEmail, IntegrationSecrets
from apps.schools.models import School
from apps.schools.serializers import SchoolCreateSerializer, SchoolUpdateSerializer
from core import email_domains
from core import email_service as es

User = get_user_model()
CONF = dict(EMAIL_PROVIDER='brevo', BREVO_API_KEY='', EMAIL_FROM_ADDRESS='no-reply@eduignite.online')
SCRIPT = settings.BASE_DIR / 'deploy' / 'resend_welcomes.py'


def school(sid, email=None):
    return School.objects.create(
        id=sid, name=f'School {sid}', short_name=sid[:3], principal='Principal', location='Buea', email=email or f'{sid.lower()}@school.cm',
        phone='237650000000', school_type='general', subsystem='anglophone', education_category='secondary',
    )


def person(matricule, role, sch, email=None, signed_in=False):
    user = User.objects.create_user(matricule=matricule, name=f'Name {matricule}', email=email or f'{matricule.lower()}@school.cm',
                                    role=role, school=sch, password='password123', is_license_paid=True)
    if signed_in:
        User.objects.filter(pk=user.pk).update(last_login=timezone.now())
    return user


class TypoTests(APITestCase):
    def test_known_typos_get_a_suggestion(self):
        self.assertEqual(email_domains.suggestion('Ama.Teacher@GMAL.com'), 'Ama.Teacher@gmail.com')
        self.assertEqual(email_domains.suggestion('head@gmail.cm'), 'head@gmail.com')
        self.assertEqual(email_domains.suggestion('bursar@yahooo.fr'), 'bursar@yahoo.fr')
        self.assertIsNone(email_domains.suggestion('head@gmail.com'))
        self.assertIsNone(email_domains.suggestion('head@school.cm'))
        self.assertIn('Did you mean head@gmail.com?', email_domains.typo_error('head@gmial.com'))
        self.assertIn('Vouliez-vous dire', email_domains.typo_error('head@gmial.com', 'fr'))

    @override_settings(**CONF)
    def test_a_mistyped_address_is_never_emailed(self):
        runtime_config.invalidate()
        self.addCleanup(runtime_config.invalidate)
        teacher = person('T-TYPO', 'TEACHER', school('TYP'), email='teacher@gmal.com')
        self.assertFalse(es._is_deliverable_email('teacher@gmal.com'))
        self.assertTrue(es._is_deliverable_email('teacher@gmail.com'))
        self.assertFalse(es.send_staff_account_email(teacher))
        self.assertFalse(FailedEmail.objects.exists())  # not even kept for later: it can never arrive

    def test_staff_cannot_be_created_with_a_mistyped_address(self):
        sch = school('STY')
        principal = person('P-STY', 'SCHOOL_ADMIN', sch)
        self.client.force_authenticate(principal)
        response = self.client.post('/api/v1/users/', {
            'name': 'New Teacher', 'email': 'new.teacher@gmail.cm', 'role': 'TEACHER', 'school': sch.id, 'school_id': sch.id,
        }, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertIn('new.teacher@gmail.com', str(response.data['errors']['email']))
        self.assertFalse(User.objects.filter(name='New Teacher').exists())

    def test_a_school_cannot_be_created_or_changed_to_a_mistyped_address(self):
        create = SchoolCreateSerializer(data={'name': 'Typo College', 'email': 'office@gmal.com'})
        self.assertFalse(create.is_valid())
        self.assertIn('office@gmail.com', str(create.errors['email']))
        sch = school('UPD')
        update = SchoolUpdateSerializer(instance=sch, data={'email': 'office@hotmial.com'}, partial=True)
        self.assertFalse(update.is_valid())
        self.assertIn('office@hotmail.com', str(update.errors['email']))


@override_settings(**CONF)
class ResendWelcomesTests(APITestCase):
    def setUp(self):
        s = IntegrationSecrets.load()
        s.email_provider, s.smtp_email, s.smtp_password = 'smtp', 'founders@gmail.com', 'abcdefghijkl'
        s.save()
        runtime_config.invalidate()
        self.addCleanup(runtime_config.invalidate)

        self.waiting = school('WAI')  # principal never signed in: the school gets its welcome again
        person('P-WAI', 'SCHOOL_ADMIN', self.waiting, email='head.wai@gmail.com')  # own address: their staff welcome too
        self.active = school('ACT')
        person('P-ACT', 'SCHOOL_ADMIN', self.active, email=self.active.email, signed_in=True)
        self.new_teacher = person('T-NEW', 'TEACHER', self.active)
        person('T-OLD', 'TEACHER', self.active, signed_in=True)
        person('T-RES', 'TEACHER', self.active, email='t-res@example.org')
        person('T-TYP', 'TEACHER', self.active, email='t-typ@gmal.com')
        person('T-PLC', 'TEACHER', self.active, email='t-plc@teacher.eduignite.local')
        gone = person('T-OFF', 'BURSAR', self.active)
        User.objects.filter(pk=gone.pk).update(is_active=False)

    def run_script(self, dry):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            exec(compile(SCRIPT.read_text(encoding='utf-8'), str(SCRIPT), 'exec'), {'DRY': dry, '__name__': 'resend_welcomes'})
        return out.getvalue()

    def test_preview_sends_and_stores_nothing(self):
        with mock.patch('core.email_transport.send') as send:
            output = self.run_script(dry=True)
        send.assert_not_called()
        self.assertFalse(FailedEmail.objects.exists())
        self.assertIn('would send: 3', output)
        self.assertNotIn('@', output.split('skipped:')[0].split('would send:')[1])  # no addresses printed

    def test_sends_to_exactly_those_who_never_acted_and_never_twice(self):
        with mock.patch('core.email_transport.send') as send:
            output = self.run_script(dry=False)
        recipients = sorted(call.kwargs['to_email'] for call in send.call_args_list)
        self.assertEqual(recipients, sorted([self.waiting.email, 'head.wai@gmail.com', self.new_teacher.email]), output)
        school_mail = next(c.kwargs for c in send.call_args_list if c.kwargs['to_email'] == self.waiting.email)
        self.assertEqual(len(school_mail['attachments']), 2)  # onboarding dossier and activation guide
        self.assertEqual(FailedEmail.objects.filter(status='sent').count(), 3)

        with mock.patch('core.email_transport.send') as send_again:
            output = self.run_script(dry=False)
        send_again.assert_not_called()
        self.assertIn('will send: 0', output)

    def test_a_failing_mailbox_keeps_them_for_the_automatic_retry(self):
        with mock.patch('core.email_transport.send', side_effect=OSError('down')):
            self.run_script(dry=False)
        self.assertEqual(FailedEmail.objects.filter(status='pending').count(), 3)


@override_settings(**CONF)
class EmailLogTests(APITestCase):
    def test_the_log_shows_each_email_without_the_address(self):
        runtime_config.invalidate()
        self.addCleanup(runtime_config.invalidate)
        teacher = person('T-LOG', 'TEACHER', school('LOG'), email='ama.teacher@gmail.com')
        with self.assertLogs('core.email_service', level='INFO') as logs:
            es.send_staff_account_email(teacher)  # no route configured: logged as not sent
            with mock.patch('core.email_service.requests.post', return_value=mock.Mock(status_code=400, text='bad <ama.teacher@gmail.com>')), \
                    mock.patch('apps.platform.runtime_config.brevo_api_key', return_value='key'):
                es.send_staff_account_email(teacher)
        joined = '\n'.join(logs.output)
        self.assertIn('event=staff_account_created to=***@gmail.com', joined)
        self.assertNotIn('ama.teacher', joined)
        self.assertNotIn(teacher.name, joined)
