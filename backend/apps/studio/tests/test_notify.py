import pytest
from django.core import mail

from apps.studio import services


@pytest.mark.django_db
def test_ready_email_goes_to_ceo_and_cto_only():
    from django.contrib.auth import get_user_model
    from apps.studio.models import Kind, TutorialTopic, VideoJob
    U = get_user_model()
    U.objects.create_user(matricule='C1', name='A', email='ceo@example.com', role='CEO', password='x')
    U.objects.create_user(matricule='C2', name='B', email='cto@example.com', role='CTO', password='x')
    U.objects.create_user(matricule='C3', name='C', email='stu@example.com', role='STUDENT', password='x')
    topic = TutorialTopic.objects.create(slug='t', level='secondary', title_en='Setup', title_fr='Config')
    job = VideoJob.objects.create(kind=Kind.TUTORIAL, topic=topic, level='secondary', language='en', formats=['laptop'])
    services.notify_ready(job)
    assert len(mail.outbox) == 1
    assert sorted(mail.outbox[0].to) == ['ceo@example.com', 'cto@example.com']
    assert '/dashboard/studio' in mail.outbox[0].body


@pytest.mark.django_db
def test_daily_planner_never_picks_the_commercial():
    from apps.studio.models import TopicStatus, TutorialTopic, VideoJob
    TutorialTopic.objects.exclude(slug='commercial-eduignite').update(status=TopicStatus.PLANNED)
    assert TutorialTopic.objects.filter(slug='commercial-eduignite', status=TopicStatus.READY).exists()
    assert services.plan_daily() is None
    assert not VideoJob.objects.exists()
