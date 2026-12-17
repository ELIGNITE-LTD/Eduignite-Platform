"""Report-card rules: student-specific optional subjects, compulsory subjects
without marks, genuine zeros, attendance visibility, failure highlighting and
the official secondary header.
"""
from datetime import date
from decimal import Decimal

from apps.attendance.models import AttendanceRecord, AttendanceSession
from apps.schools.models import SchoolClass

from .models import ClassSubject, Grade, Sequence, Subject
from .report_card_pdf import build_report_card_pdf_html, is_failing
from .test_class_marks import make_pupil, make_school, make_teacher
from .test_report_cards_principal_only import make_staff
from .utils import generate_report_card_data, generate_term_report_card_data
from rest_framework.test import APITestCase

YEAR = '2026-2027'
CARD = '/api/v1/grades/grades/report_card/'


class RulesBase(APITestCase):
    def setUp(self):
        self.school = make_school('RULES-SEC', 'secondary')
        self.klass = SchoolClass.objects.create(school=self.school, name='Form 2 A')
        self.teacher = make_teacher(self.school, 'T')
        self.principal = make_staff(self.school, 'SCHOOL_ADMIN', 'PR')
        self.math = self._subject('Mathematics', 'MATH', 4, 'mandatory')
        self.eng = self._subject('English', 'ENG', 2, 'mandatory')
        self.geo = self._subject('Geography', 'GEO', 2, 'mandatory')
        self.latin = self._subject('Latin', 'LAT', 1, 'optional')
        self.ana = make_pupil(self.school, self.klass, 'Ana', 1)
        self.ben = make_pupil(self.school, self.klass, 'Ben', 2)
        # Term 1 in Sep-Dec, term 2 in Jan-Mar, so date-scoped data can be told apart.
        seqs = list(Sequence.objects.filter(school=self.school).order_by('term', 'name'))
        ranges = {1: (date(2026, 9, 1), date(2026, 12, 15)), 2: (date(2027, 1, 5), date(2027, 3, 20)),
                  3: (date(2027, 4, 1), date(2027, 6, 30))}
        for s in seqs:
            s.start_date, s.end_date = ranges[s.term]
            s.save()
        self.s1, self.s2 = [s for s in seqs if s.term == 1]
        self.s3, self.s4 = [s for s in seqs if s.term == 2]

    def _subject(self, name, code, coef, kind):
        subject = Subject.objects.create(school=self.school, name=name, code=code, level='2', coefficient=coef)
        ClassSubject.objects.create(school_class=self.klass, subject=subject, teacher=self.teacher, type=kind)
        return subject

    def mark(self, pupil, subject, seq, score):
        return Grade.objects.create(
            school=self.school, student=pupil, subject=subject, sequence=seq, school_class=self.klass,
            class_name_snapshot=self.klass.name, score=Decimal(str(score)), teacher=self.teacher,
        )

    def rows(self, data):
        return {row['subject_name']: row for row in data['grades']}


class OptionalSubjectTests(RulesBase):
    def test_optional_subject_shows_only_for_the_student_with_marks(self):
        for pupil in (self.ana, self.ben):
            self.mark(pupil, self.math, self.s1, 12)
            self.mark(pupil, self.eng, self.s1, 12)
            self.mark(pupil, self.geo, self.s1, 12)
        self.mark(self.ben, self.latin, self.s1, 15)  # Ana skipped Latin
        ana = self.rows(generate_term_report_card_data(self.ana, 1, YEAR))
        ben = self.rows(generate_term_report_card_data(self.ben, 1, YEAR))
        self.assertNotIn('Latin', ana)
        self.assertIn('Latin', ben)
        self.assertTrue(ben['Latin']['is_optional'])
        self.assertEqual(ben['Latin']['score'], 15.0)

    def test_optional_without_any_mark_does_not_change_totals_average_or_rank(self):
        self.mark(self.ana, self.math, self.s1, 12)
        self.mark(self.ana, self.eng, self.s1, 9)
        self.mark(self.ana, self.geo, self.s1, 15)
        self.mark(self.ben, self.math, self.s1, 11)
        self.mark(self.ben, self.eng, self.s1, 11)
        self.mark(self.ben, self.geo, self.s1, 11)
        data = generate_term_report_card_data(self.ana, 1, YEAR)
        self.assertNotIn('Latin', self.rows(data))
        # (12*4 + 9*2 + 15*2) / 8 = 12.0, coefficients 8: Latin's weight is not counted.
        self.assertEqual(data['average'], 12.0)
        self.assertEqual(data['total_coefficient'], 8.0)
        self.assertEqual(data['rank'], 1)

    def test_optional_with_marks_in_only_some_sequences_is_kept(self):
        self.mark(self.ana, self.math, self.s1, 12)
        self.mark(self.ana, self.latin, self.s2, 8)  # only the second sequence
        rows = self.rows(generate_term_report_card_data(self.ana, 1, YEAR))
        self.assertIn('Latin', rows)
        self.assertEqual(rows['Latin']['average'], 8.0)
        self.assertEqual([s['sequence_id'] for s in rows['Latin']['sequence_scores']], [str(self.s2.id)])

    def test_optional_with_marks_in_term_one_only_is_absent_from_term_two(self):
        self.mark(self.ana, self.latin, self.s1, 14)
        self.mark(self.ana, self.math, self.s3, 12)
        self.assertIn('Latin', self.rows(generate_term_report_card_data(self.ana, 1, YEAR)))
        self.assertNotIn('Latin', self.rows(generate_term_report_card_data(self.ana, 2, YEAR)))

    def test_a_genuine_zero_is_a_real_mark(self):
        self.mark(self.ana, self.math, self.s1, 12)
        self.mark(self.ana, self.latin, self.s1, 0)
        data = generate_term_report_card_data(self.ana, 1, YEAR)
        rows = self.rows(data)
        self.assertIn('Latin', rows)
        self.assertTrue(rows['Latin']['has_marks'])
        self.assertEqual(rows['Latin']['score'], 0.0)
        # (12*4 + 0*1) / 5 = 9.6: the zero counts.
        self.assertEqual(data['average'], 9.6)

    def test_compulsory_subject_without_marks_stays_visible_but_is_not_counted(self):
        self.mark(self.ana, self.math, self.s1, 12)
        self.mark(self.ana, self.eng, self.s1, 14)
        data = generate_term_report_card_data(self.ana, 1, YEAR)
        rows = self.rows(data)
        self.assertIn('Geography', rows)  # compulsory, no mark
        geo = rows['Geography']
        self.assertFalse(geo['has_marks'])
        self.assertIsNone(geo['score'])
        self.assertIsNone(geo['total'])
        self.assertEqual(geo['coefficient'], 2.0)
        # Average unchanged by the empty row: (12*4 + 14*2) / 6 = 12.67.
        self.assertEqual(data['average'], 12.67)
        self.assertEqual(data['total_coefficient'], 6.0)

    def test_sequence_card_applies_the_same_rules(self):
        self.mark(self.ana, self.math, self.s1, 12)
        self.mark(self.ben, self.latin, self.s1, 10)
        rows = self.rows(generate_report_card_data(self.ana, self.s1))
        self.assertNotIn('Latin', rows)
        self.assertFalse(rows['English']['has_marks'])
        self.assertIn('Latin', self.rows(generate_report_card_data(self.ben, self.s1)))

    def test_empty_compulsory_rows_are_not_part_of_the_verification_snapshot(self):
        from .card_verification import public_card_summary

        self.mark(self.ana, self.math, self.s1, 12)
        summary = public_card_summary(generate_term_report_card_data(self.ana, 1, YEAR))
        self.assertEqual([g['subject_name'] for g in summary['grades']], ['Mathematics'])


class AttendanceVisibilityTests(RulesBase):
    def session(self, day):
        return AttendanceSession.objects.create(
            school=self.school, teacher=self.teacher, school_class=self.klass, student_class=self.klass.name,
            date=day, period='morning',
        )

    def setUp(self):
        super().setUp()
        self.mark(self.ana, self.math, self.s1, 12)
        self.mark(self.ben, self.math, self.s1, 12)

    def test_no_records_for_the_period_hides_attendance(self):
        data = generate_term_report_card_data(self.ana, 1, YEAR)
        self.assertFalse(data['attendance_recorded'])
        self.assertEqual(data['attendance'], {})

    def test_records_with_the_student_present(self):
        for day in (date(2026, 10, 1), date(2026, 10, 2)):
            AttendanceRecord.objects.create(session=self.session(day), student=self.ana, status='present')
        data = generate_term_report_card_data(self.ana, 1, YEAR)
        self.assertTrue(data['attendance_recorded'])
        self.assertEqual((data['attendance']['present'], data['attendance']['absent']), (2, 0))

    def test_genuine_absences_are_shown(self):
        s1, s2 = self.session(date(2026, 10, 1)), self.session(date(2026, 10, 2))
        AttendanceRecord.objects.create(session=s1, student=self.ana, status='absent')
        AttendanceRecord.objects.create(session=s2, student=self.ana, status='absent')
        data = generate_term_report_card_data(self.ana, 1, YEAR)
        self.assertTrue(data['attendance_recorded'])
        self.assertEqual((data['attendance']['present'], data['attendance']['absent']), (0, 2))

    def test_attendance_of_a_previous_term_is_not_this_terms(self):
        AttendanceRecord.objects.create(session=self.session(date(2026, 10, 1)), student=self.ana, status='absent')
        self.mark(self.ana, self.math, self.s3, 12)
        term2 = generate_term_report_card_data(self.ana, 2, YEAR)
        self.assertFalse(term2['attendance_recorded'])
        self.assertEqual(term2['attendance'], {})

    def test_each_student_has_their_own_attendance(self):
        AttendanceRecord.objects.create(session=self.session(date(2026, 10, 1)), student=self.ana, status='late')
        self.assertTrue(generate_term_report_card_data(self.ana, 1, YEAR)['attendance_recorded'])
        self.assertFalse(generate_term_report_card_data(self.ben, 1, YEAR)['attendance_recorded'])


class FailureHighlightingTests(RulesBase):
    def test_is_failing_boundaries(self):
        ten = Decimal('10')
        self.assertTrue(is_failing(9, ten))
        self.assertTrue(is_failing(9.99, ten))
        self.assertFalse(is_failing(10, ten))
        self.assertFalse(is_failing(10.5, ten))
        self.assertFalse(is_failing(None, ten))
        self.assertFalse(is_failing('', ten))

    def pdf(self, rows, average):
        return build_report_card_pdf_html({
            'school': {'name': 'X'}, 'student': {'name': 'Ana'}, 'pass_mark': 10.0, 'max_score': 20.0,
            'grades': rows, 'average': average, 'rank': 3, 'total_students': 30,
            'sequence': {'name': 'Seq 1', 'term': 1, 'academic_year': YEAR},
        })

    def test_rows_below_ten_are_red_and_ten_or_more_are_not(self):
        html = self.pdf([
            {'subject_name': 'Maths', 'score': 9.0}, {'subject_name': 'English', 'score': 10.0},
            {'subject_name': 'French', 'score': 14.0},
        ], 12)
        self.assertEqual(html.count("<tr class='fail'>"), 1)
        self.assertIn("<tr class='fail'><td>Maths</td>", html)

    def test_overall_average_and_rank_red_only_below_ten(self):
        self.assertIn("<b class='failv'>9.5/20</b>", self.pdf([], 9.5))
        self.assertIn("<b class='failv'>3 / 30</b>", self.pdf([], 9.5))
        self.assertNotIn("class='failv'", self.pdf([], 10.0))
        self.assertNotIn("class='failv'", self.pdf([], 15))

    def test_resumption_date_is_printed_after_the_marks(self):
        html = build_report_card_pdf_html({
            'school': {}, 'student': {}, 'grades': [{'subject_name': 'Maths', 'score': 12}],
            'resumption_date': '2027-01-06', 'sequence': {'name': 'S', 'term': 1, 'academic_year': YEAR},
        })
        self.assertGreater(html.index("class='resume'"), html.index('Maths'))

    def test_attendance_only_printed_when_recorded(self):
        base = {'school': {}, 'student': {}, 'grades': [], 'sequence': {}}
        self.assertNotIn("class='att'", build_report_card_pdf_html({**base, 'attendance': {}, 'attendance_recorded': False}))
        html = build_report_card_pdf_html({**base, 'attendance': {'present': 0, 'absent': 4, 'recorded': True}, 'attendance_recorded': True})
        self.assertIn('Days absent: <b>4</b>', html)


class OfficialHeaderTests(RulesBase):
    def test_official_info_reaches_the_card_and_pdf(self):
        s = self.school
        s.founded_year, s.opening_number, s.matriculation_number = 2003, 'No. 676/A/501/MINEDUC/CAB of 24th August 2004', 'JLIGSAD11/842/09'
        s.name_fr, s.region, s.division, s.phone = 'Lycée de Kedjom Ketinguh', 'Nord-Ouest', 'Mezam', '675384766'
        s.save()
        self.mark(self.ana, self.math, self.s1, 12)
        self.client.force_authenticate(self.principal)
        card = self.client.get(CARD, {'student_id': str(self.ana.id), 'term': 1, 'academic_year': YEAR})
        self.assertEqual(card.status_code, 200, card.data)
        school = card.data['school']
        self.assertEqual(school['matriculation_number'], 'JLIGSAD11/842/09')
        self.assertEqual(school['opening_number'], 'No. 676/A/501/MINEDUC/CAB of 24th August 2004')
        self.assertEqual(school['founded_year'], 2003)
        html = build_report_card_pdf_html(card.data, {'term': 1, 'academic_year': YEAR})
        for text in ('CREATION:', '2003', 'OPENING:', 'MATRICULATION No.:', 'JLIGSAD11/842/09', 'TEL:', '675384766',
                     'DÉLÉGATION RÉGIONALE DU NORD-OUEST', 'REGIONAL DELEGATION FOR THE NORTH WEST',
                     'LYCÉE DE KEDJOM KETINGUH', 'SCHOOL YEAR 2026/2027'):
            self.assertIn(text, html)

    def test_each_school_shows_its_own_information(self):
        other = make_school('RULES-OTH', 'secondary')
        other.matriculation_number = 'OTHER/1'
        other.save()
        self.school.matriculation_number = 'MINE/1'
        self.school.save()
        self.mark(self.ana, self.math, self.s1, 12)
        data = generate_term_report_card_data(self.ana, 1, YEAR)
        self.assertEqual(data['school']['matriculation_number'], 'MINE/1')

    def test_card_carries_the_document_style(self):
        from apps.schools import document_settings

        self.mark(self.ana, self.math, self.s1, 12)
        data = generate_term_report_card_data(self.ana, 1, YEAR)
        self.assertEqual(data['document_style']['template'], 'classic')
        self.assertFalse(data['document_style']['customized'])
        document_settings.save_setting(self.school, 'report_card', template='modern', colors={'primary': '#0f766e'})
        data = generate_term_report_card_data(self.ana, 1, YEAR)
        self.assertEqual(data['document_style']['template'], 'modern')
        self.assertEqual(data['document_style']['colors']['primary'], '#0f766e')
