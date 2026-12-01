"""Seed the tutorial catalogue.

To add a topic later, add a row here in a new data migration (or in the Django admin / shell); nothing else in the
code needs to change. A topic becomes producible when its status is ``ready``.
"""

from django.db import migrations

# (slug, level, title_en, title_fr, status, order, outline)
TOPICS = [
    ('secondary-setup-school', 'secondary', 'Setting up a school account (secondary)',
     "Configurer le compte d'un etablissement (secondaire)", 'ready', 10,
     'Sign in as the school administrator, complete the school profile, set the academic year, terms and '
     'sequences, create classes and subjects, add teachers and students.'),
    ('secondary-take-attendance', 'secondary', 'Taking attendance (secondary)',
     "Faire l'appel (secondaire)", 'planned', 20,
     'Open a class, mark students present, absent or late for a period, review the attendance summary.'),
    ('secondary-enter-marks-sequences', 'secondary', 'Entering marks and sequences (secondary)',
     'Saisir les notes et les sequences (secondaire)', 'planned', 30,
     'Choose class, subject and sequence, enter marks per student, validate and correct entries.'),
    ('secondary-generate-report-cards', 'secondary', 'Generating report cards (secondary)',
     'Generer les bulletins (secondaire)', 'planned', 40,
     'Check that marks are complete, compute averages and ranks, preview and print or share report cards.'),
    ('secondary-record-fees', 'secondary', 'Recording school fees (secondary)',
     'Enregistrer les frais de scolarite (secondaire)', 'planned', 50,
     'Set the fee structure, record a payment for a student, issue a receipt, follow outstanding balances.'),
    ('primary-class-teacher-register', 'primary', "The class teacher's register (primary)",
     "Le registre de l'enseignant (primaire)", 'planned', 110,
     'Open the class register, take daily attendance and follow each pupil.'),
    ('primary-enter-marks', 'primary', 'Entering marks (primary)',
     'Saisir les notes (primaire)', 'planned', 120,
     'Choose class and subject, enter pupils marks for a sequence and save them.'),
    ('primary-generate-report-cards', 'primary', 'Generating report cards (primary)',
     'Generer les bulletins (primaire)', 'planned', 130,
     'Compute results, preview each pupil report card and print or share them.'),
    ('primary-record-fees', 'primary', 'Recording school fees (primary)',
     'Enregistrer les frais de scolarite (primaire)', 'planned', 140,
     'Record a payment for a pupil, issue a receipt and follow outstanding balances.'),
]


def seed(apps, schema_editor):
    Topic = apps.get_model('studio', 'TutorialTopic')
    for slug, level, en, fr, status, order, outline in TOPICS:
        # get_or_create: never overwrite a topic someone has edited since.
        Topic.objects.get_or_create(slug=slug, defaults={
            'level': level, 'title_en': en, 'title_fr': fr, 'status': status, 'order': order, 'outline': outline})


class Migration(migrations.Migration):
    dependencies = [('studio', '0001_initial')]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
