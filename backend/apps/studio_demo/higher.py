"""The fake university (higher-education category) used for the higher-education tutorials.

A higher institution has its own menu: faculties and departments, programmes and levels, course units, lecturers, results with
continuous assessment and exam, tuition per programme level. Demo database only; idempotent; students are admitted through the
real admission API so the data is shaped exactly as the app shapes it.
"""
from __future__ import annotations

import datetime
from decimal import Decimal

HIGHER_SCHOOL_ID = 'UBM'
HIGHER_SCHOOL_NAME = 'Université Polytechnique de Mvog-Ada'

ACCOUNTS = {
    'SCHOOL_ADMIN': ('DEMO-H-ADMIN', 'Prof. Ndzana Pierre Abega', 'h.registrar@demo.invalid'),
    'TEACHER': ('DEMO-H-LECTURER', 'Dr. Fomba Linda Achu', 'h.lecturer@demo.invalid'),
    'BURSAR': ('DEMO-H-BURSAR', 'Mme Ebang Rose Tabi', 'h.bursar@demo.invalid'),
}
STUDENTS = [
    ('Abega Junior Franck', 'male'), ('Bih Mercy Nchang', 'female'), ('Chi Aaron Tanyi', 'male'), ('Dikongue Sandra Ewane', 'female'),
    ('Eko Patrick Mbua', 'male'), ('Fon Ruth Ngwa', 'female'), ('Gwet Hervé Nkoa', 'male'), ('Hiol Carine Abanda', 'female'),
]
UNITS = [('CSC101', 'Introduction to Programming', 6), ('CSC102', 'Discrete Mathematics', 6), ('CSC103', 'Computer Architecture', 5),
         ('CSC104', 'Communication Skills', 3), ('MAT101', 'Calculus I', 5), ('PHY101', 'Physics for Computing', 5)]


def seed(password: str) -> dict:
    from django.contrib.auth import get_user_model
    from rest_framework.test import APIClient

    from apps.higher_ed import grading_presets
    from apps.higher_ed.models import (
        AcademicPeriod, AcademicYear, CourseOffering, CourseResult, CourseUnit, CurriculumEntry, DepartmentHead, Enrolment,
        FeePayment, GradingPolicy, OrganizationalUnit, Programme, ProgrammeYear, TuitionFee,
    )
    from apps.higher_ed.results import grade_result
    from apps.schools.models import School, SchoolSettings

    User = get_user_model()
    school, _ = School.objects.get_or_create(id=HIGHER_SCHOOL_ID, defaults=dict(
        name=HIGHER_SCHOOL_NAME, short_name=HIGHER_SCHOOL_ID, principal=ACCOUNTS['SCHOOL_ADMIN'][1], location='Yaoundé',
        city_village='Yaoundé', region='Centre', division='Mfoundi', sub_division='Yaoundé 1er', address='Campus de Mvog-Ada',
        email='contact@ubm.demo.invalid', phone='+237670000002', school_type='general', subsystem='bilingual',
        education_category='higher', status='Active', motto='Knowledge for Development', description='Fake university for tutorials.',
        founded_year=2005))
    if not school.matricule:
        school.matricule = 'UBM-DEMO-26'
        school.save(update_fields=['matricule'])
    SchoolSettings.objects.get_or_create(school=school)

    from apps.registry import api as registry_api
    from apps.registry.manifest import all_manifests
    for key, manifest in all_manifests().items():
        if getattr(manifest, 'needs_school_licence', False) and not registry_api.is_installed(school, key):
            try:
                registry_api.install(school, key, note='Demo school: every app on.', notify=False)
            except Exception:  # noqa: BLE001
                pass

    def person(matricule, name, email, role):
        user = User.objects.filter(matricule=matricule).first()
        if user is None:
            return User.objects.create_user(matricule=matricule, name=name, email=email, role=role, school=school,
                                            password=password, is_license_paid=True)
        user.set_password(password)
        user.is_active = True
        user.save(update_fields=['password', 'is_active'])
        return user

    people = {role: person(m, n, e, role) for role, (m, n, e) in ACCOUNTS.items()}

    faculty, _ = OrganizationalUnit.objects.get_or_create(school=school, unit_type='faculty', name='Faculty of Science', defaults={'code': 'FS'})
    dept, _ = OrganizationalUnit.objects.get_or_create(school=school, unit_type='department', name='Computer Science',
                                                       defaults={'code': 'CSC', 'parent': faculty})
    DepartmentHead.objects.get_or_create(unit=dept, defaults={'school': school, 'user': people['TEACHER']})
    programme, _ = Programme.objects.get_or_create(school=school, name='BSc Computer Science', defaults=dict(
        department=dept, award_level='licence', duration_years=3))
    years = [ProgrammeYear.objects.get_or_create(programme=programme, number=n)[0] for n in (1, 2, 3)]
    ay, _ = AcademicYear.objects.get_or_create(school=school, label='2026/2027', defaults=dict(
        start_date=datetime.date(2026, 9, 7), end_date=datetime.date(2027, 7, 10), is_current=True))
    s1, _ = AcademicPeriod.objects.get_or_create(academic_year=ay, name='Semester 1', defaults=dict(
        start_date=datetime.date(2026, 9, 7), end_date=datetime.date(2027, 1, 30)))
    AcademicPeriod.objects.get_or_create(academic_year=ay, name='Semester 2', defaults=dict(
        start_date=datetime.date(2027, 2, 8), end_date=datetime.date(2027, 6, 30)))
    GradingPolicy.objects.get_or_create(school=school, defaults={'preset_key': 'scale_20'})
    policy = GradingPolicy.objects.get(school=school)

    offerings = []
    for code, title, credits in UNITS:
        unit, _ = CourseUnit.objects.get_or_create(school=school, code=code, defaults=dict(department=dept, title=title, credits=credits))
        CurriculumEntry.objects.get_or_create(school=school, programme=programme, programme_year=years[0], course_unit=unit)
        offering, _ = CourseOffering.objects.get_or_create(school=school, course_unit=unit, academic_period=s1)
        offering.lecturers.add(people['TEACHER'])
        offerings.append(offering)
    for year in years:
        TuitionFee.objects.get_or_create(school=school, programme_year=year, academic_year=ay, name='Tuition',
                                         defaults={'amount': 250000 + 25000 * year.number})

    client = APIClient()
    client.force_authenticate(people['SCHOOL_ADMIN'])
    already = Enrolment.objects.filter(school=school).count()
    for i, (name, gender) in enumerate(STUDENTS):
        if already >= len(STUDENTS):          # admitted on an earlier run: never admit the same people twice
            break
        client.post('/api/v1/higher-ed/students/', {'name': name, 'gender': gender, 'programme': str(programme.id),
                                                    'programme_year': str(years[0].id)}, format='json')
    enrolments = list(Enrolment.objects.filter(school=school).select_related('student', 'student__user').order_by('student__name'))
    if enrolments:                                   # one student the recorder can sign in as
        first = enrolments[0].student
        if not User.objects.filter(matricule='DEMO-H-STUDENT').exists():
            first.user.matricule = 'DEMO-H-STUDENT'
            first.matricule = 'DEMO-H-STUDENT'
            first.user.save(update_fields=['matricule'])
            first.save(update_fields=['matricule'])
        first.user.set_password(password)
        first.user.is_active = True
        first.user.save(update_fields=['password', 'is_active'])

    made = 0
    today = datetime.date.today()
    for i, enrolment in enumerate(enrolments):
        for k, offering in enumerate(offerings):
            ca, exam = Decimal(str(6 + (i * 2 + k) % 5)), Decimal(str(5 + (i * 3 + k * 2) % 6))
            total, grade, points, passed = grade_result(policy.preset_key, policy.thresholds, ca, exam)
            _, created = CourseResult.objects.get_or_create(school=school, offering=offering, student=enrolment.student, defaults=dict(
                ca_score=ca, exam_score=exam, total_score=total, grade=grade, grade_points=points, passed=passed,
                status='published' if k < 4 else 'submitted', entered_by=people['TEACHER']))
            made += int(created)
        if i % 4 != 3:
            fee = TuitionFee.objects.get(programme_year=enrolment.programme_year, academic_year=ay, name='Tuition')
            FeePayment.objects.get_or_create(school=school, enrolment=enrolment, receipt_number=f'DEMO-H-RC-{i + 1:04d}', defaults=dict(
                amount=fee.amount if i % 2 else fee.amount // 2, method=['mtn_momo', 'orange_money', 'cash', 'bank'][i % 4],
                reference=f'DEMO-H-PAY-{i + 1:04d}', paid_on=today - datetime.timedelta(days=(i * 5) % 30), received_by=people['BURSAR']))
    school.student_count = len(enrolments)
    school.teacher_count = 1
    school.save(update_fields=['student_count', 'teacher_count'])
    return {'school': school.name, 'students': len(enrolments), 'results': made}
