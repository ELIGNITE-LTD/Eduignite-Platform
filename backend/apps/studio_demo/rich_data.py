"""Lively demo data for the Studio's footage: more pupils, fee payments, a fortnight of attendance, announcements.

Fake people and fake money in the demo database only. Every block is idempotent and isolated: a problem in one never stops the others
(the footage still works with fewer numbers), and ``seed_demo_school`` never fails because of it.
"""
from __future__ import annotations

import datetime
import logging
from decimal import Decimal

logger = logging.getLogger(__name__)

FIRST = ['Aurelie', 'Brice', 'Carine', 'Dieudonné', 'Estelle', 'Franck', 'Grâce', 'Hervé', 'Ines', 'Junior', 'Kevin', 'Laure',
         'Marc', 'Nadège', 'Olivier', 'Prisca', 'Quentin', 'Rosine', 'Steve', 'Tatiana', 'Ulrich', 'Vanessa', 'Wilfried', 'Yvonne']
LAST = ['Mbarga', 'Fouda', 'Tchamba', 'Kamga', 'Nkeng', 'Fonyuy', 'Ndzi', 'Abena', 'Etoundi', 'Ondoa', 'Mvondo', 'Tabi', 'Ayuk',
        'Fotso', 'Ewane', 'Mukete', 'Biyong', 'Manga', 'Eyenga', 'Wafo', 'Kenfack', 'Achu', 'Bella', 'Tagne']


def generated_students(class_names: list, n: int = 45) -> list:
    """[(matricule, name, gender, class_name)] for n extra pupils spread over the existing classes."""
    out = []
    for i in range(n):
        first, last = FIRST[i % len(FIRST)], LAST[(i * 7 + 3) % len(LAST)]
        out.append((f'DEMO-G{i + 1:02d}', f'{last} {first}', 'female' if i % 2 else 'male', class_names[i % len(class_names)]))
    return out


def _safe(label):
    def deco(fn):
        def run(*a, **kw):
            try:
                return fn(*a, **kw)
            except Exception:  # noqa: BLE001
                logger.exception('Demo data block %r failed; continuing', label)
                return 0
        return run
    return deco


@_safe('fees')
def seed_fees(school, students, academic_year, people, prefix: str = 'DEMO') -> int:
    from apps.fees.models import FeeStructure, Payment
    structures = {}
    for klass in {s.school_class for s in students if s.school_class_id}:
        amount = Decimal(45000 + (hash(klass.name) % 5) * 10000)
        structures[klass.pk], _ = FeeStructure.objects.get_or_create(
            school=school, name=f'School fees {klass.name}', academic_year=academic_year,
            defaults=dict(role='STUDENT', school_class=klass, amount=amount, currency='XAF', is_mandatory=True,
                          due_date=datetime.date(2026, 11, 30)))
    methods = ['mtn_momo', 'orange_money', 'cash', 'mtn_momo', 'bank_transfer']
    made, today = 0, datetime.date.today()
    from django.utils import timezone
    for i, st in enumerate(students):
        if i % 5 in (3, 4) or not st.school_class_id:      # about 40 % have not paid yet, so the ledger is realistic
            continue
        fs = structures.get(st.school_class_id)
        if fs is None:
            continue
        ref = f'{prefix}-PAY-{i + 1:04d}'
        if Payment.objects.filter(reference_number=ref).exists():
            continue
        part = fs.amount if i % 3 else fs.amount / 2
        Payment.objects.create(
            school=school, payer=st.user, student=st, fee_structure=fs, bursar=people.get('BURSAR'), amount=part, currency='XAF',
            payment_method=methods[i % len(methods)], reference_number=ref, status='confirmed',
            payment_date=today - datetime.timedelta(days=(i * 3) % 28), confirmed_at=timezone.now(), receipt_number=f'{prefix}-RC-{i + 1:04d}')
        made += 1
    return made


@_safe('attendance')
def seed_attendance(school, classes, students_by_class, teacher, days: int = 10) -> int:
    from apps.attendance.models import AttendanceRecord, AttendanceSession
    made, day, count = 0, datetime.date.today(), 0
    while count < days:
        day -= datetime.timedelta(days=1)
        if day.weekday() >= 5:
            continue
        count += 1
        for klass in classes:
            kids = students_by_class.get(klass.pk, [])
            if not kids:
                continue
            session, created = AttendanceSession.objects.get_or_create(
                school=school, school_class=klass, date=day, session_type='daily',
                defaults=dict(teacher=teacher, student_class=klass.name, period='daily'))
            if not created:
                continue
            for j, st in enumerate(kids):
                roll = (j * 7 + day.toordinal()) % 20
                status = 'absent' if roll == 0 else 'late' if roll == 1 else 'excused' if roll == 2 and j % 4 == 0 else 'present'
                AttendanceRecord.objects.create(session=session, student=st, status=status)
                made += 1
    return made


@_safe('announcements')
def seed_announcements(school, sender) -> int:
    from apps.announcements.models import Announcement
    items = [
        ('Term 1 report cards are ready', 'Report cards for Sequence 1 are now available. Parents can view them from their account.'),
        ('Parents meeting this Saturday', 'All parents are invited to the school hall at 9:00 for the term meeting with the principal.'),
        ('School fees reminder', 'Please settle the first instalment before the end of the month. You can pay from your phone with your personal link.'),
        ('Inter-class sports day', 'Sports day will take place on Friday. Students should come in their sports uniform.'),
    ]
    made = 0
    for title, content in items:
        if not Announcement.objects.filter(school=school, title=title).exists():
            Announcement.objects.create(school=school, sender=sender, title=title, content=content, target='ALL')
            made += 1
    return made
