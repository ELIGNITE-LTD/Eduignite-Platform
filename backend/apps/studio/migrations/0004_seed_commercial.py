"""Add the EduIgnite commercial (YouTube 16:9 and TikTok 9:16) to the Studio catalogue. It is requested on purpose and never
picked by the daily planner."""

from django.db import migrations


def add(apps, schema_editor):
    Topic = apps.get_model('studio', 'TutorialTopic')
    Topic.objects.update_or_create(slug='commercial-eduignite', defaults=dict(
        level='secondary', status='ready', order=900,
        title_en='EduIgnite commercial (YouTube and TikTok)',
        title_fr='Publicité EduIgnite (YouTube et TikTok)',
        outline='A short commercial: the problems schools face and how EduIgnite solves them. '
                'Laptop format is for YouTube (16:9), phone format is for TikTok (9:16).'))


def remove(apps, schema_editor):
    apps.get_model('studio', 'TutorialTopic').objects.filter(slug='commercial-eduignite').delete()


class Migration(migrations.Migration):
    dependencies = [('studio', '0003_job_run_now')]
    operations = [migrations.RunPython(add, remove)]
