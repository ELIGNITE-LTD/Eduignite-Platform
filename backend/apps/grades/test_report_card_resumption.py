"""The school resumption date the principal prints on report cards.

Set once per period (a sequence, or a term of an academic year) from the
report-card section; every card of that period carries it, and only that
period's cards.
"""
from .models import ReportCardResumption
from .test_report_cards_principal_only import PrincipalOnlyBase, make_staff
from .test_class_marks import make_school

URL = '/api/v1/grades/grades/report-card-resumption/'
CARD = '/api/v1/grades/grades/report_card/'
PDF = '/api/v1/grades/grades/report-card-pdf/'
PUBLISH = '/api/v1/grades/grades/report-cards/publish/'
YEAR = '2026-2027'


class ResumptionDateTests(PrincipalOnlyBase):
    def put(self, user, payload):
        self.client.force_authenticate(user)
        return self.client.put(URL, payload, format='json')

    def term_card(self, user, term=1):
        self.client.force_authenticate(user)
        return self.client.get(CARD, {'student_id': str(self.pupil.id), 'term': term, 'academic_year': YEAR})

    def test_principal_sets_a_term_date_and_it_prints_on_that_terms_cards_only(self):
        saved = self.put(self.principal, {'term': 1, 'academic_year': YEAR, 'resumes_on': '2027-01-06'})
        self.assertEqual(saved.status_code, 200, saved.data)
        self.assertEqual(saved.data['resumes_on'], '2027-01-06')

        self.client.force_authenticate(self.principal)
        read = self.client.get(URL, {'term': 1, 'academic_year': YEAR})
        self.assertEqual(read.data['resumes_on'], '2027-01-06')

        card = self.term_card(self.principal)
        self.assertEqual(card.status_code, 200, card.data)
        self.assertEqual(card.data['resumption_date'], '2027-01-06')
        # Another term, and a sequence card, carry no date until one is set for them.
        self.assertEqual(self.term_card(self.principal, term=2).data.get('resumption_date', ''), '')
        seq_card = self.get(self.principal, CARD)
        self.assertEqual(seq_card.data['resumption_date'], '')

    def test_sequence_date_is_separate_and_can_be_changed_or_removed(self):
        self.assertEqual(self.put(self.principal, {'sequence_id': str(self.seq.id), 'resumes_on': '2026-11-02'}).status_code, 200)
        self.assertEqual(self.get(self.principal, CARD).data['resumption_date'], '2026-11-02')
        self.put(self.principal, {'sequence_id': str(self.seq.id), 'resumes_on': '2026-11-09'})
        self.assertEqual(self.get(self.principal, CARD).data['resumption_date'], '2026-11-09')
        self.assertEqual(ReportCardResumption.objects.filter(school=self.school).count(), 1)
        cleared = self.put(self.principal, {'sequence_id': str(self.seq.id), 'resumes_on': ''})
        self.assertEqual(cleared.data['resumes_on'], '')
        self.assertEqual(self.get(self.principal, CARD).data['resumption_date'], '')
        self.assertFalse(ReportCardResumption.objects.exists())

    def test_changing_the_date_does_not_reissue_the_card(self):
        from .models import ReportCardIssue

        self.get(self.principal, CARD)
        self.put(self.principal, {'sequence_id': str(self.seq.id), 'resumes_on': '2026-11-02'})
        self.get(self.principal, CARD)
        self.assertEqual(ReportCardIssue.objects.filter(student=self.pupil).count(), 1)

    def test_published_card_shows_the_date_to_the_student(self):
        self.put(self.principal, {'sequence_id': str(self.seq.id), 'resumes_on': '2026-11-02'})
        self.client.force_authenticate(self.principal)
        self.client.post(PUBLISH, {
            'class_id': str(self.klass.id), 'class_name': self.klass.name,
            'scope': 'SEQUENCE', 'sequence_id': str(self.seq.id),
        }, format='json')
        response = self.get(self.student_user, CARD)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['resumption_date'], '2026-11-02')

    def test_only_the_principal_side_can_set_or_read_it(self):
        payload = {'term': 1, 'academic_year': YEAR, 'resumes_on': '2027-01-06'}
        for user in (self.class_teacher, self.student_user):
            self.assertEqual(self.put(user, payload).status_code, 403, user.role)
        self.client.force_authenticate(self.class_teacher)
        self.assertEqual(self.client.get(URL, {'term': 1, 'academic_year': YEAR}).status_code, 403)
        self.assertFalse(ReportCardResumption.objects.exists())

    def test_vice_principal_can_set_it(self):
        vice = make_staff(self.school, 'SUB_ADMIN', 'VP')
        self.assertEqual(self.put(vice, {'term': 1, 'academic_year': YEAR, 'resumes_on': '2027-01-06'}).status_code, 200)

    def test_another_schools_sequence_is_refused(self):
        other = make_school('RC-RES2', self.category)
        other_seq = other.sequences.first()
        response = self.put(self.principal, {'sequence_id': str(other_seq.id), 'resumes_on': '2027-01-06'})
        self.assertEqual(response.status_code, 404)
        self.assertFalse(ReportCardResumption.objects.exists())

    def test_bad_input_is_a_clear_400(self):
        for payload in (
            {'term': 1, 'academic_year': YEAR, 'resumes_on': '06/01/2027'},
            {'term': 4, 'academic_year': YEAR, 'resumes_on': '2027-01-06'},
            {'term': 1, 'resumes_on': '2027-01-06'},
            {'sequence_id': 'not-a-uuid', 'resumes_on': '2027-01-06'},
        ):
            self.assertEqual(self.put(self.principal, payload).status_code, 400, payload)

    def test_server_pdf_carries_the_banner(self):
        from unittest.mock import patch

        self.put(self.principal, {'sequence_id': str(self.seq.id), 'resumes_on': '2027-01-06'})
        with patch('apps.ai_features.pdf_utils.render_html_to_pdf', return_value=b'%PDF') as render:
            response = self.get(self.principal, PDF)
        self.assertEqual(response.status_code, 200)
        html = render.call_args.args[0]
        self.assertIn('School resumes on', html)
        self.assertIn('Wednesday 6 January 2027', html)


class SecondaryResumptionDateTests(ResumptionDateTests):
    category = 'secondary'
    sid = 'RC-SEC'
