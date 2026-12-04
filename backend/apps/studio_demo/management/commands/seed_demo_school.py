"""Create (or top up) the fake secondary school used by the Studio recorder.

Idempotent: running it twice leaves one school, one set of accounts. Refuses to run
unless ENVIRONMENT=demo (or DEMO_MODE=1).
"""
from __future__ import annotations

import datetime
from decimal import Decimal

from django.core.management.base import BaseCommand
from django.db import transaction

from apps.studio_demo.guard import require_demo_mode

DEMO_PASSWORD = 'Demo@Studio2026'
DEMO_SCHOOL_ID = 'LBM'
DEMO_SCHOOL_NAME = 'Lycée Bilingue de Mvog-Ada'
ACADEMIC_YEAR = '2026-2027'

# role -> (matricule, name, email)
ACCOUNTS = {
    'CEO': ('DEMO-FOUNDER', 'Mbarga Etienne Fouda', 'founder@demo.invalid'),
    'SCHOOL_ADMIN': ('DEMO-ADMIN', 'Ngono Beatrice Atangana', 'principal@demo.invalid'),
    'TEACHER': ('DEMO-TEACHER', 'Tchamba Joseph Kamga', 'teacher@demo.invalid'),
    'BURSAR': ('DEMO-BURSAR', 'Onana Clarisse Essomba', 'bursar@demo.invalid'),
    'LIBRARIAN': ('DEMO-LIBRARIAN', 'Nkeng Prudence Fonyuy', 'librarian@demo.invalid'),
    'STUDENT': ('DEMO-STUDENT', 'Biyong Aurelien Mballa', 'student@demo.invalid'),
    'PARENT': ('DEMO-PARENT', 'Mballa Roger Biyong', 'parent@demo.invalid'),
}

EXTRA_TEACHERS = [
    ('DEMO-T2', 'Fotso Hermine Djoumessi'),
    ('DEMO-T3', 'Ewane Samuel Mukete'),
    ('DEMO-T4', 'Abena Sylvie Mfoumou'),
]

STUDENTS = [
    ('DEMO-S02', 'Nguemo Cedric Tagne', 'male', 'Form 1'),
    ('DEMO-S03', 'Fonkam Lydia Achu', 'female', 'Form 1'),
    ('DEMO-S04', 'Etoundi Marie-Claire Bella', 'female', 'Form 2'),
    ('DEMO-S05', 'Kenfack Brice Wafo', 'male', 'Form 2'),
    ('DEMO-S06', 'Tabi Grace Ayuk', 'female', '6ème'),
    ('DEMO-S07', 'Ondoa Yves Manga', 'male', '6ème'),
    ('DEMO-S08', 'Mvondo Sandrine Eyenga', 'female', '5ème'),
]

SUBJECTS = [
    ('Mathematics', 'MTH', 4), ('English Language', 'ENG', 3), ('French', 'FRE', 3),
    ('Physics', 'PHY', 2), ('Biology', 'BIO', 2), ('History', 'HIS', 2),
    ('Geography', 'GEO', 2), ('Computer Science', 'ICT', 2),
]


class Command(BaseCommand):
    help = 'Create the fake demo secondary school, its test accounts, classes, students and marks (demo mode only).'

    def handle(self, *args, **options):
        require_demo_mode()
        with transaction.atomic():
            summary = seed()
        self.stdout.write(self.style.SUCCESS(
            f"Demo school ready: {summary['school']} | password for every demo account: {DEMO_PASSWORD}"
        ))


def _user(model, matricule, name, email, role, school=None, **extra):
    user = model.objects.filter(matricule=matricule).first()
    if user is None:
        user = model.objects.create_user(
            matricule=matricule, name=name, email=email, role=role, school=school,
            password=DEMO_PASSWORD, is_license_paid=True, **extra,
        )
    else:
        user.set_password(DEMO_PASSWORD)
        user.is_active = True
        user.save(update_fields=['password', 'is_active'])
    return user


def seed() -> dict:
    from django.contrib.auth import get_user_model

    from apps.grades.models import ClassSubject, Grade, Sequence, Subject
    from apps.schools import secondary_setup
    from apps.schools.models import School, SchoolClass, SubSchool
    from apps.students.models import ParentStudentLink, Student

    User = get_user_model()

    school, _ = School.objects.get_or_create(
        id=DEMO_SCHOOL_ID,
        defaults=dict(
            name=DEMO_SCHOOL_NAME, short_name=DEMO_SCHOOL_ID, principal=ACCOUNTS['SCHOOL_ADMIN'][1],
            location='Yaoundé', city_village='Yaoundé', region='Centre', division='Mfoundi',
            sub_division='Yaoundé 1er', address='Rue Mvog-Ada, face Carrefour Total',
            email='contact@lbm.demo.invalid', phone='+237670000000', school_type='general',
            subsystem='bilingual', education_category='secondary', status='Active',
            motto='Travail - Discipline - Réussite', description='Fake school for tutorials.',
            founded_year=2009,
        ),
    )
    if not school.matricule:
        school.matricule = 'LBM-DEMO-26'
        school.save(update_fields=['matricule'])

    # The school works in the seeded year, and every app a school can have is switched on, so no screen shown in a video
    # says "this feature is not available" or opens on an empty year.
    from apps.registry import api as registry_api
    from apps.registry.manifest import all_manifests
    from apps.schools.models import SchoolSettings
    settings_row, _ = SchoolSettings.objects.get_or_create(school=school)
    if settings_row.academic_year != ACADEMIC_YEAR:
        settings_row.academic_year = ACADEMIC_YEAR
        settings_row.save(update_fields=['academic_year'])
    for key, manifest in all_manifests().items():
        if getattr(manifest, 'needs_school_licence', False) and not registry_api.is_installed(school, key):
            try:
                registry_api.install(school, key, note='Demo school: every app on.', notify=False)
            except Exception:  # noqa: BLE001 - core or per-user apps cannot be installed per school; skip them
                pass

    people = {}
    for role, (matricule, name, email) in ACCOUNTS.items():
        people[role] = _user(User, matricule, name, email, role, None if role == 'CEO' else school)
    if not school.principal_user_id:
        school.principal_user = people['SCHOOL_ADMIN']
        school.save(update_fields=['principal_user'])
    teachers = [people['TEACHER']] + [
        _user(User, m, n, f'{m.lower()}@demo.invalid', 'TEACHER', school) for m, n in EXTRA_TEACHERS
    ]

    en = SubSchool.objects.get_or_create(school=school, name='Anglophone General Section')[0]
    fr = SubSchool.objects.get_or_create(school=school, name='Francophone General Section')[0]
    classes = []
    classes += secondary_setup.bulk_create_classes(school, en, 'en', [secondary_setup.FIRST])['created']
    classes += secondary_setup.bulk_create_classes(school, fr, 'fr', [secondary_setup.FIRST])['created']
    classes = list(SchoolClass.objects.filter(school=school))
    by_name = {c.name: c for c in classes}

    subjects = []
    for name, code, coefficient in SUBJECTS:
        subject, _ = Subject.objects.get_or_create(
            school=school, code=code,
            defaults=dict(name=name, level='all', coefficient=Decimal(coefficient)),
        )
        subjects.append(subject)
    for i, klass in enumerate(classes):
        for j, subject in enumerate(subjects):
            ClassSubject.objects.get_or_create(
                school_class=klass, subject=subject,
                defaults={'teacher': teachers[(i + j) % len(teachers)]},
            )

    sequence, _ = Sequence.objects.get_or_create(
        school=school, academic_year=ACADEMIC_YEAR, term=1, name='Sequence 1',
        defaults=dict(start_date=datetime.date(2026, 9, 7), end_date=datetime.date(2026, 10, 30), is_active=True),
    )

    from apps.studio_demo import rich_data
    roster = [('DEMO-STUDENT', ACCOUNTS['STUDENT'][1], 'male', 'Form 1')] + STUDENTS + rich_data.generated_students(sorted(by_name))
    made = []
    for i, (matricule, name, gender, class_name) in enumerate(roster):
        klass = by_name.get(class_name)
        if klass is None:
            continue
        user = _user(User, matricule, name, f'{matricule.lower()}@demo.invalid', 'STUDENT', school)
        student, _ = Student.objects.get_or_create(
            user=user,
            defaults=dict(
                school=school, school_class=klass, student_class=klass.name, class_level=klass.name,
                section=klass.sub_school.name if klass.sub_school_id else 'General', name=name,
                matricule=matricule, gender=gender, admission_number=f'LBM/26/{i + 1:03d}',
                date_of_birth=datetime.date(2012 + (i % 3), 1 + i % 12, 10 + i % 18),
                place_of_birth='Yaoundé', guardian_name=ACCOUNTS['PARENT'][1], guardian_phone='+237680000000',
            ),
        )
        made.append(student)
        for k, subject in enumerate(subjects):
            Grade.objects.get_or_create(
                student=student, subject=subject, sequence=sequence,
                defaults=dict(school=school, school_class=klass, class_name_snapshot=klass.name,
                              score=Decimal(str(8 + (i * 3 + k * 5) % 12)), teacher=teachers[k % len(teachers)]),
            )
    if made:
        ParentStudentLink.objects.get_or_create(
            parent=people['PARENT'], student=made[0], defaults={'relationship': 'father', 'is_primary': True},
        )
    kids_by_class = {}
    for st in made:
        kids_by_class.setdefault(st.school_class_id, []).append(st)
    rich_data.seed_fees(school, made, ACADEMIC_YEAR, people)
    rich_data.seed_attendance(school, classes, kids_by_class, people['TEACHER'])
    rich_data.seed_announcements(school, people['SCHOOL_ADMIN'])
    school.student_count = Student.objects.filter(school=school).count()
    school.teacher_count = len(teachers)
    school.save(update_fields=['student_count', 'teacher_count'])
    summary = {'school': school.name, 'students': len(made), 'classes': len(classes)}
    try:    # the primary demo school sits beside the secondary one; a problem there never stops the secondary seed
        from apps.studio_demo import primary
        summary['primary'] = primary.seed(DEMO_PASSWORD, ACADEMIC_YEAR)
    except Exception:  # noqa: BLE001
        import logging
        logging.getLogger(__name__).exception('Primary demo school failed; continuing')
    try:
        from apps.studio_demo import higher
        summary['higher'] = higher.seed(DEMO_PASSWORD)
    except Exception:  # noqa: BLE001
        import logging
        logging.getLogger(__name__).exception('Higher-education demo school failed; continuing')
    return summary
