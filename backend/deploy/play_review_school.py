"""Create (or top up) the Google Play review school on the live site: studio-server stages play-review-school-preview /
play-review-school. Runs inside the live web container; set DRY = False to write.

Google's reviewers must be able to sign in to the Android app (Play Console > App content > Sign in details). This builds one
obviously fake secondary school with sample classes, subjects, students, marks for both sequences of term 1, fees, attendance
and announcements, plus four reviewer accounts: school admin, teacher, parent and student.

* The reviewer accounts are created WITHOUT a password. The owner sets each one in the app ("Activate account": matricule +
  new password), so no password is ever chosen, printed or stored by this script.
* Every address ends in .eduignite.local, which the mailer never sends to, and nothing here sends email anyway.
* The school is left out of the public directory and the public headline numbers (apps/schools/demo.py).
* Idempotent: running it again only adds what is missing and never touches a password that is already set.
Prints only the fake school's own details and counts.
"""

import datetime
import secrets
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.db import transaction

from apps.schools.demo import PLAY_REVIEW_SCHOOL_ID

DRY = globals().get("DRY", True)

ACADEMIC_YEAR = "2026-2027"
DOMAIN = "play-review.eduignite.local"
SCHOOL_NAME = "EduIgnite Demo Secondary School"

# role -> (matricule prefix, name shown in the app). A random suffix is added once, at creation.
REVIEWERS = {
    "SCHOOL_ADMIN": ("PLAY-ADMIN", "Demo Principal"),
    "TEACHER": ("PLAY-TEACHER", "Demo Teacher"),
    "PARENT": ("PLAY-PARENT", "Demo Parent"),
    "STUDENT": ("PLAY-STUDENT", "Demo Student"),
}
LABELS = {"SCHOOL_ADMIN": "School admin", "TEACHER": "Teacher", "PARENT": "Parent", "STUDENT": "Student"}

EXTRA_TEACHERS = [("PLAY-T2", "Fotso Hermine"), ("PLAY-T3", "Ewane Samuel"), ("PLAY-T4", "Abena Sylvie")]
SUBJECTS = [
    ("Mathematics", "MTH", 4), ("English Language", "ENG", 3), ("French", "FRE", 3), ("Physics", "PHY", 2),
    ("Biology", "BIO", 2), ("History", "HIS", 2), ("Geography", "GEO", 2), ("Computer Science", "ICT", 2),
]
SEQUENCES = [
    ("Sequence 1", datetime.date(2026, 9, 7), datetime.date(2026, 10, 30), False),
    ("Sequence 2", datetime.date(2026, 11, 2), datetime.date(2026, 12, 18), True),
]
SAMPLE_STUDENTS = 30

User = get_user_model()


def _new_account(school, role, matricule, name):
    user = User.objects.create_user(
        matricule=matricule, name=name, email=f"{matricule.lower()}@{DOMAIN}", role=role, school=school,
        is_license_paid=True,
    )
    # No password: create_user leaves it empty, which Django treats as usable, so mark it unusable explicitly. The owner
    # sets it with "Activate account", which only accepts accounts without a usable password.
    user.set_unusable_password()
    user.save(update_fields=["password"])
    return user


def _reviewer(school, role):
    prefix, name = REVIEWERS[role]
    user = User.objects.filter(school=school, role=role, matricule__startswith=prefix + "-").order_by("date_joined").first()
    if user is not None:
        return user
    while True:
        matricule = f"{prefix}-{secrets.token_hex(2).upper()}"
        if not User.objects.filter(matricule=matricule).exists():
            return _new_account(school, role, matricule, name)


def _sample(school, role, matricule, name):
    """A sample person; an existing account with that matricule elsewhere is never touched (None)."""
    user = User.objects.filter(matricule=matricule).first()
    if user is None:
        return _new_account(school, role, matricule, name)
    return user if user.school_id == school.pk else None


def _school():
    from apps.schools.models import School, SchoolSettings

    school, created = School.objects.get_or_create(
        id=PLAY_REVIEW_SCHOOL_ID,
        defaults=dict(
            name=SCHOOL_NAME, short_name="EDU DEMO", principal=REVIEWERS["SCHOOL_ADMIN"][1],
            location="Yaoundé", city_village="Yaoundé", region="Centre", division="Mfoundi", sub_division="Yaoundé 1er",
            address="Demonstration school, not a real address", email=f"school@{DOMAIN}", phone="+237600000000",
            school_type="general", subsystem="bilingual", education_category="secondary", status="Active",
            motto="Learn - Grow - Succeed", description="Demonstration school for Google Play review. Not a real school.",
            founded_year=2020,
        ),
    )
    if not school.matricule:
        school.matricule = "EDU-DEMO-PLAY"
        school.save(update_fields=["matricule"])
    settings_row, _ = SchoolSettings.objects.get_or_create(school=school)
    if settings_row.academic_year != ACADEMIC_YEAR:
        settings_row.academic_year = ACADEMIC_YEAR
        settings_row.save(update_fields=["academic_year"])
    return school, created


def _every_app(school):
    """Switch on every app a school can have, so reviewers never meet "this feature is not available"."""
    from apps.registry import api as registry_api
    from apps.registry.manifest import all_manifests

    for key, manifest in all_manifests().items():
        if getattr(manifest, "needs_school_licence", False) and not registry_api.is_installed(school, key):
            try:
                registry_api.install(school, key, note="Google Play review school: every app on.", notify=False)
            except Exception:  # noqa: BLE001 - core or per-user apps cannot be installed per school; skip them
                pass


def build():
    from apps.grades.models import ClassSubject, Grade, Sequence, Subject
    from apps.schools import secondary_setup
    from apps.schools.models import SchoolClass, SubSchool
    from apps.students.models import ParentStudentLink, Student
    from apps.studio_demo import rich_data

    school, school_created = _school()
    _every_app(school)

    people = {role: _reviewer(school, role) for role in REVIEWERS}
    if not school.principal_user_id:
        school.principal_user = people["SCHOOL_ADMIN"]
        school.save(update_fields=["principal_user"])
    teachers = [people["TEACHER"]] + [t for t in (_sample(school, "TEACHER", m, n) for m, n in EXTRA_TEACHERS) if t]

    en = SubSchool.objects.get_or_create(school=school, name="Anglophone General Section")[0]
    fr = SubSchool.objects.get_or_create(school=school, name="Francophone General Section")[0]
    secondary_setup.bulk_create_classes(school, en, "en", [secondary_setup.FIRST])
    secondary_setup.bulk_create_classes(school, fr, "fr", [secondary_setup.FIRST])
    classes = list(SchoolClass.objects.filter(school=school).order_by("name"))
    by_name = {c.name: c for c in classes}

    subjects = []
    for name, code, coefficient in SUBJECTS:
        subject, _ = Subject.objects.get_or_create(
            school=school, code=code, defaults=dict(name=name, level="all", coefficient=Decimal(coefficient)),
        )
        subjects.append(subject)
    for i, klass in enumerate(classes):
        for j, subject in enumerate(subjects):
            ClassSubject.objects.get_or_create(
                school_class=klass, subject=subject, defaults={"teacher": teachers[(i + j) % len(teachers)]},
            )

    sequences = []
    for name, start, end, active in SEQUENCES:
        sequence, _ = Sequence.objects.get_or_create(
            school=school, academic_year=ACADEMIC_YEAR, term=1, name=name,
            defaults=dict(start_date=start, end_date=end, is_active=active),
        )
        sequences.append(sequence)

    first_class = "Form 1" if "Form 1" in by_name else (classes[0].name if classes else None)
    roster = [(people["STUDENT"].matricule, people["STUDENT"].name, "male", first_class)] + [
        (m.replace("DEMO-", "PLAY-", 1), n, g, c)
        for m, n, g, c in rich_data.generated_students(sorted(by_name), n=SAMPLE_STUDENTS)
    ]
    made, marks = [], 0
    for i, (matricule, name, gender, class_name) in enumerate(roster):
        klass = by_name.get(class_name)
        if klass is None:
            continue
        user = people["STUDENT"] if i == 0 else _sample(school, "STUDENT", matricule, name)
        if user is None:
            continue
        student, _ = Student.objects.get_or_create(
            user=user,
            defaults=dict(
                school=school, school_class=klass, student_class=klass.name, class_level=klass.name,
                section=klass.sub_school.name if klass.sub_school_id else "General", name=name, matricule=matricule,
                gender=gender, admission_number=f"EDU-DEMO/26/{i + 1:03d}",
                date_of_birth=datetime.date(2011 + (i % 4), 1 + i % 12, 10 + i % 18), place_of_birth="Yaoundé",
                guardian_name=people["PARENT"].name, guardian_phone="+237600000001",
            ),
        )
        made.append(student)
        for s, sequence in enumerate(sequences):
            for k, subject in enumerate(subjects):
                _, new = Grade.objects.get_or_create(
                    student=student, subject=subject, sequence=sequence,
                    defaults=dict(
                        school=school, school_class=klass, class_name_snapshot=klass.name,
                        score=Decimal(str(8 + (i * 3 + k * 5 + s * 2) % 12)), teacher=teachers[k % len(teachers)],
                    ),
                )
                marks += int(new)
    if made:
        ParentStudentLink.objects.get_or_create(
            parent=people["PARENT"], student=made[0], defaults={"relationship": "father", "is_primary": True},
        )
    kids_by_class = {}
    for st in made:
        kids_by_class.setdefault(st.school_class_id, []).append(st)
    rich_data.seed_fees(school, made, ACADEMIC_YEAR, people, prefix="PLAY")
    rich_data.seed_attendance(school, classes, kids_by_class, people["TEACHER"])
    rich_data.seed_announcements(school, people["SCHOOL_ADMIN"])
    school.student_count = Student.objects.filter(school=school).count()
    school.teacher_count = len(teachers)
    school.save(update_fields=["student_count", "teacher_count"])
    return dict(school=school, created=school_created, people=people, classes=len(classes), subjects=len(subjects),
                students=len(made), new_marks=marks)


def report_accounts(people):
    print("Reviewer accounts (enter the matricule as the username in Play Console):")
    for role, user in people.items():
        state = "password set" if user.has_usable_password() else "NOT ACTIVATED - set its password in the app: Activate account"
        print(f"  {LABELS[role]:<13} {user.matricule:<18} {state}")


def main():
    from apps.schools.models import School

    if DRY:
        school = School.objects.filter(pk=PLAY_REVIEW_SCHOOL_ID).first()
        print(f"PREVIEW (nothing written). School {PLAY_REVIEW_SCHOOL_ID}: {'exists' if school else 'would be created'}")
        if school:
            people = {}
            for role, (prefix, _) in REVIEWERS.items():
                user = User.objects.filter(school=school, role=role, matricule__startswith=prefix + "-").first()
                if user:
                    people[role] = user
            report_accounts(people)
        print(f"Would add (if missing): 4 reviewer accounts without passwords, {len(EXTRA_TEACHERS)} more teachers, "
              f"{SAMPLE_STUDENTS + 1} students, {len(SUBJECTS)} subjects, marks for {len(SEQUENCES)} sequences, fees, "
              "attendance, announcements.")
        return
    with transaction.atomic():
        summary = build()
    s = summary["school"]
    print(f"{s.name} ({s.pk}) {'created' if summary['created'] else 'topped up'}: classes {summary['classes']}, "
          f"subjects {summary['subjects']}, students {summary['students']}, new marks {summary['new_marks']}")
    report_accounts(summary["people"])


main()
