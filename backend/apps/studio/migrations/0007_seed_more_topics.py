"""More tutorials and commercials, so the daily video is never the same one twice.

* secondary-teacher-marks / secondary-principal-report-cards replace the two planned placeholders
  (secondary-enter-marks-sequences, secondary-generate-report-cards): the old rows are renamed when they exist.
* four more commercials (report cards, teachers, fees and families, school records) beside commercial-eduignite.
"""

from django.db import migrations

TUTORIALS = [
    ('secondary-enter-marks-sequences', 'secondary-teacher-marks', 'How a teacher enters marks',
     'Comment un enseignant saisit les notes', 30,
     'A teacher opens an assigned class, downloads the printable mark sheet, fills it by hand and scans it back, '
     'imports an Excel file or types the marks, reviews them and saves. Also: the AI marking tool and My Marks Summary.'),
    ('secondary-generate-report-cards', 'secondary-principal-report-cards', 'How the principal generates report cards',
     'Comment le proviseur génère les bulletins', 40,
     'The principal opens Academic Governance, chooses a class and a sequence, generates and explains one report card, '
     'downloads the whole class, publishes to families and verifies a card by scanning its QR code.'),
]

COMMERCIALS = [
    ('commercial-report-cards', 'Commercial: report cards that build themselves', 'Publicité : des bulletins qui se font tout seuls', 901,
     'Marks in three ways, a complete report card per student, and a QR code to prove it is genuine.'),
    ('commercial-teachers', 'Commercial: give teachers their evenings back', 'Publicité : rendez leurs soirées aux enseignants', 902,
     'Printable mark sheets with scan or import, one-tap attendance and AI help the teacher stays in control of.'),
    ('commercial-fees-families', 'Commercial: fees without the chase', 'Publicité : les frais sans courir après', 903,
     'Fees per student, pay links parents use from their phones, announcements and the principal dashboard.'),
    ('commercial-school-records', 'Commercial: official school documents made easy', 'Publicité : les documents officiels en toute simplicité', 904,
     'ID cards by the batch, the transcripts registry and the public school website.'),
]


def add(apps, schema_editor):
    Topic = apps.get_model('studio', 'TutorialTopic')
    for old, slug, en, fr, order, outline in TUTORIALS:
        row = Topic.objects.filter(slug=old).first()
        if row is not None and not Topic.objects.filter(slug=slug).exists():
            row.slug = slug
            row.save(update_fields=['slug'])
        Topic.objects.update_or_create(slug=slug, defaults=dict(
            level='secondary', status='ready', order=order, title_en=en, title_fr=fr, outline=outline))
    for slug, en, fr, order, outline in COMMERCIALS:
        Topic.objects.update_or_create(slug=slug, defaults=dict(
            level='secondary', status='ready', order=order, title_en=en, title_fr=fr, outline=outline))


def remove(apps, schema_editor):
    Topic = apps.get_model('studio', 'TutorialTopic')
    Topic.objects.filter(slug__in=[c[0] for c in COMMERCIALS]).delete()
    for old, slug, *_ in TUTORIALS:
        Topic.objects.filter(slug=slug).update(slug=old, status='planned')


class Migration(migrations.Migration):
    dependencies = [('studio', '0006_job_brief')]
    operations = [migrations.RunPython(add, remove)]
