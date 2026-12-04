"""Primary and nursery tutorials (recorded in the primary demo school): ready topics for the new catalog entries.

Idempotent: updates every catalog entry, so rows added to the catalog after migration 0008 shipped are created here.
"""

from django.db import migrations


def add(apps, schema_editor):
    from studio_engine.topics.activities import entries
    Topic = apps.get_model('studio', 'TutorialTopic')
    for e in entries():
        Topic.objects.update_or_create(slug=e['slug'], defaults=dict(
            level=e['level'], status='ready', order=e['order'], title_en=e['title'][0], title_fr=e['title'][1],
            outline=e['intro'][0]))


class Migration(migrations.Migration):
    dependencies = [('studio', '0008_seed_all_activities')]
    operations = [migrations.RunPython(add, migrations.RunPython.noop)]
