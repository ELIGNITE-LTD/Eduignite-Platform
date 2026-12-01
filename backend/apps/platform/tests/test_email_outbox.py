"""The second email route (a mailbox), the outbox of failed emails, and the language each school's emails are written in."""

from unittest import mock

from django.contrib.auth import get_user_model
from django.test import override_settings
from rest_framework.test import APITestCase

from apps.platform import email_outbox, runtime_config
from apps.platform.models import FailedEmail, IntegrationSecrets
from apps.schools.models import School
from core import email_service as es
from core import email_transport

User = get_user_model()
URL = '/api/v1/platform/email-provider/'
CONF = dict(EMAIL_PROVIDER='brevo', BREVO_API_KEY='', EMAIL_FROM_ADDRESS='no-reply@eduignite.online')


def school(sid, subsystem, email=None):
    return School.objects.create(
        id=sid, name=f'School {sid}', short_name=sid[:3], principal='Principal', location='Buea', email=email or f'{sid.lower()}@school.cm',
        phone='237650000000', school_type='general', subsystem=subsystem, education_category='secondary',
    )


def person(matricule, role, sch=None, **extra):
    return User.objects.create_user(matricule=matricule, name=f'Name {matricule}', email=f'{matricule.lower()}@school.cm', role=role,
                                    school=sch, password='password123', is_license_paid=True, **extra)


@override_settings(**CONF)
class LanguageAndOutboxTests(APITestCase):
    def setUp(self):
        runtime_config.invalidate()
        self.addCleanup(runtime_config.invalidate)

    def capture(self, fn, *args):
        out = []
        token = es.CAPTURE.set(out)
        try:
            fn(*args)
        finally:
            es.CAPTURE.reset(token)
        return out

    def test_each_school_gets_its_own_language(self):
        for sid, sub, expect_fr, expect_en in [('FRS', 'francophone', True, False), ('ENS', 'anglophone', False, True), ('BIS', 'bilingual', True, True)]:
            sch = school(sid, sub)
            teacher = person(f'T-{sid}', 'TEACHER', sch)
            mail = self.capture(es.send_staff_account_email, teacher)[0]
            self.assertEqual('votre compte' in mail['subject'] or 'Votre compte' in mail['html'], expect_fr, sid)
            self.assertEqual('staff account is ready' in mail['subject'], expect_en, sid)
            welcome = self.capture(es.send_school_onboarding_email, sch)[0]
            self.assertEqual('Bienvenue sur EduIgnite' in welcome['subject'], expect_fr, sid)
            self.assertEqual('Welcome to EduIgnite' in welcome['subject'], expect_en, sid)
            names = [a.filename for a in welcome['attachments']]
            self.assertEqual(len(names), 4 if sub == 'bilingual' else 2, names)

    def test_a_failed_email_is_kept_whole_and_a_reset_link_is_not(self):
        sch = school('KEP', 'francophone')
        teacher = person('T-KEP', 'TEACHER', sch)
        self.assertFalse(es.send_staff_account_email(teacher))  # no route configured
        row = FailedEmail.objects.get()
        self.assertEqual((row.event, row.to_email, row.status), ('staff_account_created', teacher.email, 'pending'))
        self.assertIn('Bonjour', row.html)
        es.send_password_reset_email(teacher, 'https://x/reset', 30)
        self.assertEqual(FailedEmail.objects.count(), 1)

    def test_pending_emails_are_sent_once_a_route_works(self):
        sch = school('SND', 'anglophone')
        person('T-SND', 'TEACHER', sch)
        es.send_staff_account_email(User.objects.get(matricule='T-SND'))
        s = IntegrationSecrets.load()
        s.email_provider, s.smtp_email, s.smtp_password = 'smtp', 'founders@gmail.com', 'abcdefghijkl'
        s.save()
        runtime_config.invalidate()
        with mock.patch('core.email_transport.send') as send:
            result = email_outbox.resend_pending()
        self.assertEqual((result['sent'], result['remaining']), (1, 0))
        self.assertEqual(send.call_args.kwargs['email'], 'founders@gmail.com')
        row = FailedEmail.objects.get()
        self.assertEqual((row.status, row.html), ('sent', ''))

    def test_a_route_that_fails_keeps_everything_waiting(self):
        sch = school('WAT', 'anglophone')
        es.send_staff_account_email(person('T-WAT', 'TEACHER', sch))
        s = IntegrationSecrets.load()
        s.email_provider, s.smtp_email, s.smtp_password = 'smtp', 'founders@gmail.com', 'abcdefghijkl'
        s.save()
        runtime_config.invalidate()
        with mock.patch('core.email_transport.send', side_effect=OSError('down')):
            result = email_outbox.resend_pending()
        self.assertEqual((result['sent'], result['failed'], result['remaining']), (0, 1, 1))
        self.assertEqual(FailedEmail.objects.get().status, 'pending')


@override_settings(**CONF)
class SwitchTests(APITestCase):
    def setUp(self):
        runtime_config.invalidate()
        self.addCleanup(runtime_config.invalidate)
        self.ceo = person('SW-CEO', 'CEO')
        self.teacher_school = school('SWT', 'bilingual')
        self.new_teacher = person('SW-T1', 'TEACHER', self.teacher_school)

    def test_only_founders_may_switch(self):
        self.client.force_authenticate(self.new_teacher)
        self.assertEqual(self.client.get(URL).status_code, 403)

    def test_a_mailbox_that_refuses_is_not_saved(self):
        self.client.force_authenticate(self.ceo)
        with mock.patch('core.email_transport.verify', side_effect=email_transport.SmtpProblem('The mailbox refused the password.')):
            res = self.client.post(URL, {'provider': 'smtp', 'email': 'f@gmail.com', 'password': 'wrong'}, format='json')
        self.assertEqual(res.status_code, 400)
        self.assertIn('refused', res.data['detail'])
        self.assertEqual(IntegrationSecrets.load().email_provider, '')

    def test_switching_saves_the_mailbox_rebuilds_missed_welcomes_and_sends_them(self):
        self.client.force_authenticate(self.ceo)
        with mock.patch('core.email_transport.verify', return_value=('smtp.gmail.com', 587)), \
                mock.patch('core.email_transport.send') as send, \
                mock.patch('apps.platform.tasks.resend_failed_emails.delay', side_effect=lambda: email_outbox.resend_pending()):
            res = self.client.post(URL, {'provider': 'smtp', 'email': 'f@gmail.com', 'password': 'abcd efgh ijkl'}, format='json')
        self.assertEqual(res.status_code, 200, res.data)
        s = IntegrationSecrets.load()
        self.assertEqual((s.email_provider, s.smtp_email, s.smtp_password, s.smtp_host, s.smtp_port), ('smtp', 'f@gmail.com', 'abcdefghijkl', 'smtp.gmail.com', 587))
        self.assertNotIn('smtp_password', res.data)
        self.assertEqual(res.data['catch_up']['schools'], 1)
        self.assertEqual(res.data['catch_up']['staff'], 1)
        sent_to = sorted(c.kwargs['to_email'] for c in send.call_args_list)
        self.assertEqual(sent_to, sorted([self.teacher_school.email, self.new_teacher.email]))
        # Bilingual school: both languages in the one message.
        subjects = [c.kwargs['subject'] for c in send.call_args_list]
        self.assertTrue(all(' / ' in s for s in subjects), subjects)
        # Doing it again never repeats a welcome.
        with mock.patch('core.email_transport.verify', return_value=('smtp.gmail.com', 587)), \
                mock.patch('core.email_transport.send') as again, \
                mock.patch('apps.platform.tasks.resend_failed_emails.delay', side_effect=lambda: email_outbox.resend_pending()):
            self.client.post(URL, {'provider': 'smtp', 'email': 'f@gmail.com'}, format='json')
        self.assertEqual(again.call_count, 0)

    def test_people_who_already_signed_in_are_not_sent_a_welcome(self):
        from django.utils import timezone
        User.objects.filter(pk=self.new_teacher.pk).update(last_login=timezone.now())
        plan = email_outbox.catch_up(30, dry_run=True)
        self.assertEqual(plan['staff'], 0)
        self.assertEqual(FailedEmail.objects.count(), 0)  # a preview writes nothing


class TransportTests(APITestCase):
    def test_servers_are_worked_out_from_the_address(self):
        self.assertEqual(email_transport.resolve_server('a@gmail.com'), ('smtp.gmail.com', 587))
        self.assertEqual(email_transport.resolve_server('a@outlook.com'), ('smtp.office365.com', 587))
        self.assertEqual(email_transport.resolve_server('a@gmail.com', 'mail.x.cm', 465), ('mail.x.cm', 465))
        self.assertEqual(email_transport.clean_password('abcd efgh\tijkl'), 'abcdefghijkl')
