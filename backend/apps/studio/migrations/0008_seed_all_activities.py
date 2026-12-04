"""One ready tutorial topic for every activity of the platform (see studio_engine/topics/activities.py)."""

from django.db import migrations


def add(apps, schema_editor):
    from studio_engine.topics.activities import entries
    Topic = apps.get_model('studio', 'TutorialTopic')
    for e in entries():
        Topic.objects.update_or_create(slug=e['slug'], defaults=dict(
            level=e['level'], status='ready', order=e['order'], title_en=e['title'][0], title_fr=e['title'][1],
            outline=e['intro'][0]))


def remove(apps, schema_editor):
    from studio_engine.topics.activities import entries
    Topic = apps.get_model('studio', 'TutorialTopic')
    Topic.objects.filter(slug__in=[e['slug'] for e in entries()]).update(status='planned')


class Migration(migrations.Migration):
    dependencies = [('studio', '0007_seed_more_topics')]
    operations = [migrations.RunPython(add, remove)]
