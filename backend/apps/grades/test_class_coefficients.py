"""A subject's coefficient is set per class: changing it for one class never moves the others."""
from datetime import date
from decimal import Decimal

from apps.registry import api as registry_api
from apps.schools.models import SchoolClass
from apps.schools.test_secondary_setup import BULK, SecondaryBase
from apps.students import api as students_api

from .coefficients import ClassCoefficients
from .models import ClassSubject, Grade, Sequence, Subject
from .test_class_marks import ClassMarksBase
from .utils import calculate_period_average, calculate_sequence_average, generate_report_card_data

LINKS = '/api/v1/schools/hierarchy/subjects/'
SUBJECTS = '/api/v1/grades/subjects/'


def pupil(school, klass, n):
    return students_api.enrol_student(
        user=None, name=f'Pupil {n}', matricule=f'{school.id}S{n:03d}', school=school, school_class=klass,
        student_class=klass.name, class_level=klass.name, section='English', admission_number=f'{school.id}-S{n}',
    )


class CoefficientBase(SecondaryBase):
    def setUp(self):
        super().setUp()
        self.maths = Subject.objects.create(school=self.sec, name='Maths', code='MTH', level='x', coefficient=4)
        self.eng = Subject.objects.create(school=self.sec, name='English', code='ENG', level='x', coefficient=2)
        self.f1_maths = ClassSubject.objects.create(school_class=self.f1, subject=self.maths)
        self.f2_maths = ClassSubject.objects.create(school_class=self.f2, subject=self.maths)
        self.c6_maths = ClassSubject.objects.create(school_class=self.c6, subject=self.maths)
        self.f1_eng = ClassSubject.objects.create(school_class=self.f1, subject=self.eng)
        self.f2_eng = ClassSubject.objects.create(school_class=self.f2, subject=self.eng)

    def patch(self, link, **data):
        return self.client.patch(f'{LINKS}{link.id}/', data, format='json')

    def coefficients(self):
        return {
            link.school_class.name: link.effective_coefficient
            for link in ClassSubject.objects.filter(subject=self.maths).select_related('school_class', 'subject')
        }


class EditOneClassTests(CoefficientBase):
    def test_changing_one_class_leaves_the_other_classes_alone(self):
        response = self.patch(self.f1_maths, coefficient='6')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['coefficient'], '6.00')
        self.assertEqual(self.coefficients(), {'Form 1': Decimal('6'), 'Lower Sixth': Decimal('4'), '6ème': Decimal('4')})
        self.maths.refresh_from_db()
        self.assertEqual(self.maths.coefficient, Decimal('4.00'))

    def test_list_shows_each_class_its_own_coefficient(self):
        self.patch(self.f1_maths, coefficient='6')
        self.patch(self.f2_maths, coefficient='5')
        rows = self.client.get(LINKS, {'page_size': 100}).data
        rows = rows['results'] if isinstance(rows, dict) else rows
        by_class = {(r['class_name'], r['subject_name']): r['coefficient'] for r in rows}
        self.assertEqual(by_class[('Form 1', 'Maths')], '6.00')
        self.assertEqual(by_class[('Lower Sixth', 'Maths')], '5.00')
        self.assertEqual(by_class[('6ème', 'Maths')], '4.00')

    def test_resending_the_same_coefficient_with_a_teacher_change_pins_nothing(self):
        # The screen sends the class's current coefficient along with a teacher change.
        response = self.patch(
            self.f1_maths, school_class=str(self.f1.id), subject=str(self.maths.id), teacher=str(self.t1.id),
            type='mandatory', coefficient='4.00',
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.f1_maths.refresh_from_db()
        self.assertIsNone(self.f1_maths.coefficient)
        self.assertEqual(self.f1_maths.teacher_id, self.t1.id)

    def test_teacher_change_without_coefficient_is_accepted(self):
        response = self.patch(self.f1_maths, teacher=str(self.t2.id))
        self.assertEqual(response.status_code, 200, response.data)
        self.f1_maths.refresh_from_db()
        self.assertEqual(self.f1_maths.teacher_id, self.t2.id)
        self.assertEqual(Subject.objects.filter(school=self.sec).count(), 2)

    def test_setting_the_subject_value_back_follows_the_subject_again(self):
        self.patch(self.f1_maths, coefficient='6')
        self.patch(self.f1_maths, coefficient='4')
        self.f1_maths.refresh_from_db()
        self.assertIsNone(self.f1_maths.coefficient)

    def test_adding_an_existing_subject_to_a_class_with_its_own_coefficient(self):
        f3 = SchoolClass.objects.create(school=self.sec, sub_school=self.en, name='Form 3', cycle='first')
        response = self.client.post(
            LINKS, {'school_class': str(f3.id), 'subject': str(self.maths.id), 'coefficient': '3', 'type': 'mandatory'},
            format='json',
        )
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['coefficient'], '3.00')
        self.assertEqual(self.coefficients()['Form 3'], Decimal('3'))
        self.assertEqual(self.coefficients()['Form 1'], Decimal('4'))
        self.maths.refresh_from_db()
        self.assertEqual(self.maths.coefficient, Decimal('4.00'))

    def test_switching_the_subject_of_a_link_drops_the_old_class_coefficient(self):
        self.patch(self.f1_maths, coefficient='6')
        bio = Subject.objects.create(school=self.sec, name='Biology', code='BIO', level='x', coefficient=3)
        response = self.patch(self.f1_maths, subject=str(bio.id))
        self.assertEqual(response.status_code, 200, response.data)
        self.f1_maths.refresh_from_db()
        self.assertEqual(self.f1_maths.subject_id, bio.id)
        self.assertEqual(self.f1_maths.effective_coefficient, Decimal('3'))

    def test_school_wide_subject_edit_sets_every_class(self):
        registry_api.install(self.sec, 'grades', notify=False)
        self.patch(self.f1_maths, coefficient='6')
        response = self.client.patch(f'{SUBJECTS}{self.maths.id}/', {'coefficient': '5'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(set(self.coefficients().values()), {Decimal('5')})

    def test_school_wide_rename_keeps_class_coefficients(self):
        registry_api.install(self.sec, 'grades', notify=False)
        self.patch(self.f1_maths, coefficient='6')
        response = self.client.patch(f'{SUBJECTS}{self.maths.id}/', {'name': 'Mathematics', 'coefficient': '4'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(self.coefficients()['Form 1'], Decimal('6'))


class SetupFlowTests(CoefficientBase):
    def test_bulk_add_keeps_the_typed_coefficient_on_that_class(self):
        f3 = SchoolClass.objects.create(school=self.sec, sub_school=self.en, name='Form 3', cycle='first')
        response = self.client.post(
            BULK, {'mode': 'custom', 'classes': [str(f3.id)], 'subjects': [{'name': 'Maths', 'coefficient': 7}]},
            format='json',
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(self.coefficients()['Form 3'], Decimal('7'))
        self.assertEqual(self.coefficients()['Form 1'], Decimal('4'))

    def test_copying_a_class_carries_its_coefficients(self):
        self.patch(self.f1_maths, coefficient='6')
        f3 = SchoolClass.objects.create(school=self.sec, sub_school=self.en, name='Form 3', cycle='first')
        response = self.client.post(BULK, {'mode': 'copy', 'from_class': str(self.f1.id), 'classes': [str(f3.id)]}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(self.coefficients()['Form 3'], Decimal('6'))


class AverageTests(CoefficientBase):
    """Same marks, different coefficient per class, so the class averages differ."""

    def setUp(self):
        super().setUp()
        self.f1_maths.coefficient = Decimal('3')
        self.f1_maths.save()
        self.seq = Sequence.objects.create(
            school=self.sec, academic_year='2026-2027', name='Sequence 1', term=1,
            start_date=date(2026, 9, 1), end_date=date(2026, 10, 30), is_active=True,
        )
        self.ana = pupil(self.sec, self.f1, 1)
        self.ben = pupil(self.sec, self.f2, 2)
        for student, klass in ((self.ana, self.f1), (self.ben, self.f2)):
            Grade.objects.create(student=student, subject=self.maths, sequence=self.seq, school=self.sec,
                                 school_class=klass, score=Decimal('16'))
            Grade.objects.create(student=student, subject=self.eng, sequence=self.seq, school=self.sec,
                                 school_class=klass, score=Decimal('10'))

    def test_sequence_average_uses_the_class_coefficient(self):
        # Form 1: (16*3 + 10*2) / 5 = 13.60 ; Lower Sixth: (16*4 + 10*2) / 6 = 14.00
        self.assertEqual(calculate_sequence_average(self.ana, self.seq), Decimal('13.60'))
        self.assertEqual(calculate_sequence_average(self.ben, self.seq), Decimal('14.00'))

    def test_period_average_uses_the_class_coefficient(self):
        self.assertEqual(calculate_period_average(self.ana, [self.seq]), Decimal('13.60'))
        self.assertEqual(calculate_period_average(self.ben, [self.seq]), Decimal('14.00'))

    def test_report_card_lists_the_class_coefficient(self):
        card = generate_report_card_data(self.ana, self.seq)
        coefficients = {row['subject_name']: row['coefficient'] for row in card['grades']}
        self.assertEqual(coefficients, {'Maths': 3.0, 'English': 2.0})

    def test_lookup_falls_back_to_the_subject(self):
        lookup = ClassCoefficients()
        self.assertEqual(lookup.get(self.maths, self.f1), Decimal('3'))
        self.assertEqual(lookup.get(self.maths, self.f2.id), Decimal('4'))
        self.assertEqual(lookup.get(self.maths, None), Decimal('4'))


class BasicClassMarksGridTests(ClassMarksBase):
    def test_grid_weighs_marks_with_this_class_coefficient(self):
        link = ClassSubject.objects.get(school_class=self.klass, subject=self.math)
        link.coefficient = Decimal('5')
        link.save()
        ClassSubject.objects.create(school_class=self.other_class, subject=self.math)
        self.save((self.ana, self.math, 'ca', 14), (self.ana, self.math, 'exam', 14),
                  (self.ana, self.eng, 'ca', 8), (self.ana, self.eng, 'exam', 8))
        grid = self.grid().data['grid']
        subjects = {s['code']: s['coefficient'] for s in grid['subjects']}
        self.assertEqual(subjects['MATH'], 5)
        # (14*5 + 8*1) / 6 = 13.00
        self.assertEqual(self.row(self.grid(), self.ana)['average'], 13)
        other = ClassSubject.objects.get(school_class=self.other_class, subject=self.math)
        self.assertEqual(other.effective_coefficient, Decimal('3'))
