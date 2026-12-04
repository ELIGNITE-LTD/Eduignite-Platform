"""The fake primary school (Basic Education category) used for the primary tutorials.

Same idea as the secondary demo school: fake people and money, demo database only, idempotent. A basic school has a different
menu (no exams, AI or library for staff), class levels instead of cycles and its own ladder, so the primary tutorials must be
recorded in a school of that category.
"""
from __future__ import annotations

import datetime
from decimal import Decimal

PRIMARY_SCHOOL_ID = 'EPM'
PRIMARY_SCHOOL_NAME = 'Ecole Primaire Bilingue de Mvog-Ada'

ACCOUNTS = {
    'SCHOOL_ADMIN': ('DEMO-P-ADMIN', 'Nana Josephine Ateba', 'p.head@demo.invalid'),
    'TEACHER': ('DEMO-P-TEACHER', 'Etame Paul Mbassi', 'p.teacher@demo.invalid'),
    'BURSAR': ('DEMO-P-BURSAR', 'Ngo Marthe Biloa', 'p.bursar@demo.invalid'),
    'PARENT': ('DEMO-P-PARENT', 'Owona Daniel Ze', 'p.parent@demo.invalid'),
}
PUPILS = [
    ('DEMO-P-STUDENT', 'Owona Lea Marie', 'female', 'Class 1 A'),
    ('DEMO-P-S02', 'Kouam Ethan Brice', 'male', 'Class 1 A'),
    ('DEMO-P-S03', 'Mbock Ruth Estelle', 'female', 'Class 1 A'),
    ('DEMO-P-S04', 'Ndongo Samuel Yves', 'male', 'Class 1 A'),
    ('DEMO-P-S05', 'Tamba Joy Prisca', 'female', 'Class 3 A'),
    ('DEMO-P-S06', 'Fonge David Neba', 'male', 'Class 3 A'),
    ('DEMO-P-S07', 'Abessolo Clarisse Ines', 'female', 'Class 3 A'),
    ('DEMO-P-S08', 'Zang Kevin Arnaud', 'male', 'Class 3 A'),
    ('DEMO-P-S09', 'Ebogo Mireille Nadine', 'female', 'Class 5 A'),
    ('DEMO-P-S10', 'Nkoulou Brandon Ivan', 'male', 'Class 5 A'),
    ('DEMO-P-S11', 'Atangana Sylvie Laure', 'female', 'Class 5 A'),
    ('DEMO-P-S12', 'Bikoe Franck Olivier', 'male', 'Class 5 A'),
    ('DEMO-P-N01', 'Mintya Alice Dorine', 'female', 'Nursery 3 A'),
    ('DEMO-P-N02', 'Essono Noah Cyrille', 'male', 'Nursery 3 A'),
    ('DEMO-P-N03', 'Bayiha Sarah Mireille', 'female', 'Nursery 3 A'),
]
SUBJECTS = [('Mathematics', 'MTH', 4), ('English Language', 'ENG', 3), ('Science', 'SCI', 2), ('Social Studies', 'SOC', 2)]


def seed(password: str, academic_year: str) -> dict:
    from django.contrib.auth import get_user_model

    from apps.grades.models import ClassSubject, Grade, Sequence, Subject
    from apps.schools.models import ClassLevel, School, SchoolClass, SchoolSettings, SubSchool
    from apps.students.models import ParentStudentLink, Student
    from apps.studio_demo import rich_data

    User = get_user_model()

    def person(matricule, name, email, role):
        user = User.objects.filter(matricule=matricule).first()
        if user is None:
            return User.objects.create_user(matricule=matricule, name=name, email=email, role=role, school=school,
                                            password=password, is_license_paid=True)
        user.set_password(password)
        user.is_active = True
        user.save(update_fields=['password', 'is_active'])
        return user

    school, _ = School.objects.get_or_create(id=PRIMARY_SCHOOL_ID, defaults=dict(
        name=PRIMARY_SCHOOL_NAME, short_name=PRIMARY_SCHOOL_ID, principal=ACCOUNTS['SCHOOL_ADMIN'][1], location='Yaoundé',
        city_village='Yaoundé', region='Centre', division='Mfoundi', sub_division='Yaoundé 1er', address='Rue Mvog-Ada',
        email='contact@epm.demo.invalid', phone='+237670000001', school_type='general', subsystem='bilingual',
        education_category='basic', status='Active', motto='Learn, Grow, Shine', description='Fake primary school for tutorials.',
        founded_year=2012))
    if not school.matricule:
        school.matricule = 'EPM-DEMO-26'
        school.save(update_fields=['matricule'])
    row, _ = SchoolSettings.objects.get_or_create(school=school)
    if row.academic_year != academic_year:
        row.academic_year = academic_year
        row.save(update_fields=['academic_year'])

    from apps.registry import api as registry_api
    from apps.registry.manifest import all_manifests
    for key, manifest in all_manifests().items():       # every app on, so no video shows "feature not available"
        if getattr(manifest, 'needs_school_licence', False) and not registry_api.is_installed(school, key):
            try:
                registry_api.install(school, key, note='Demo school: every app on.', notify=False)
            except Exception:  # noqa: BLE001
                pass

    people = {role: person(m, n, e, role) for role, (m, n, e) in ACCOUNTS.items()}
    if not school.principal_user_id:
        school.principal_user = people['SCHOOL_ADMIN']
        school.save(update_fields=['principal_user'])

    section = SubSchool.objects.filter(school=school).order_by('name').first() or SubSchool.objects.create(school=school, name='Anglophone Section')
    classes = {}
    for name in sorted({p[3] for p in PUPILS}):
        level = ClassLevel.objects.filter(school=school, name=name.rsplit(' ', 1)[0]).first()
        klass, _ = SchoolClass.objects.get_or_create(school=school, name=name, defaults=dict(
            sub_school=section, cycle=SchoolClass.Cycle.NURSERY if name.startswith('Nursery') else SchoolClass.Cycle.PRIMARY, level=level, stream='A', class_master=people['TEACHER']))
        classes[name] = klass

    subjects = [Subject.objects.get_or_create(school=school, code=code, defaults=dict(name=n, level='all', coefficient=Decimal(c)))[0]
                for n, code, c in SUBJECTS]
    for klass in classes.values():
        for subject in subjects:
            ClassSubject.objects.get_or_create(school_class=klass, subject=subject, defaults={'teacher': people['TEACHER']})
    sequence, _ = Sequence.objects.get_or_create(school=school, academic_year=academic_year, term=1, name='Sequence 1', defaults=dict(
        start_date=datetime.date(2026, 9, 7), end_date=datetime.date(2026, 10, 30), is_active=True))

    made = []
    for i, (matricule, name, gender, class_name) in enumerate(PUPILS):
        klass = classes[class_name]
        user = person(matricule, name, f'{matricule.lower()}@demo.invalid', 'STUDENT')
        student, _ = Student.objects.get_or_create(user=user, defaults=dict(
            school=school, school_class=klass, student_class=klass.name, class_level=klass.name, section=section.name, name=name,
            matricule=matricule, gender=gender, admission_number=f'EPM/26/{i + 1:03d}',
            date_of_birth=datetime.date(2016 + (i % 3), 1 + i % 12, 10 + i % 18), place_of_birth='Yaoundé',
            guardian_name=ACCOUNTS['PARENT'][1], guardian_phone='+237680000001'))
        made.append(student)
        for k, subject in enumerate(subjects):
            Grade.objects.get_or_create(student=student, subject=subject, sequence=sequence, defaults=dict(
                school=school, school_class=klass, class_name_snapshot=klass.name,
                score=Decimal(str(9 + (i * 3 + k * 4) % 11)), teacher=people['TEACHER']))
    if made:
        ParentStudentLink.objects.get_or_create(parent=people['PARENT'], student=made[0],
                                                defaults={'relationship': 'father', 'is_primary': True})
    by_class = {}
    for st in made:
        by_class.setdefault(st.school_class_id, []).append(st)
    # Nursery developmental areas and a few ratings, so the Nursery Ratings page is not empty in the tutorials.
    from apps.grades.models import AssessmentArea, AssessmentRating
    areas = []
    for n, (en, fr) in enumerate([('Language and communication', 'Langage et communication'), ('Numbers and early maths', 'Nombres et premiers calculs'),
                                  ('Social and emotional growth', 'Developpement social et affectif'), ('Motor skills', 'Motricite'),
                                  ('Art and creativity', 'Art et creativite')]):
        area, _ = AssessmentArea.objects.get_or_create(school=school, name=en, defaults={'name_fr': fr, 'order_index': n, 'active': True})
        areas.append(area)
    for i, st in enumerate(s for s in made if s.school_class.name.startswith('Nursery')):
        for k, area in enumerate(areas):
            AssessmentRating.objects.get_or_create(student=st, area=area, academic_year=academic_year, term=1, defaults={
                'school': school, 'level': 1 + (i + k) % 4, 'rated_by': people['TEACHER']})
    rich_data.seed_fees(school, made, academic_year, people, prefix='DEMO-P')
    rich_data.seed_attendance(school, list(classes.values()), by_class, people['TEACHER'])
    rich_data.seed_announcements(school, people['SCHOOL_ADMIN'])
    school.student_count = len(made)
    school.teacher_count = 1
    school.save(update_fields=['student_count', 'teacher_count'])
    return {'school': school.name, 'pupils': len(made), 'classes': len(classes)}
