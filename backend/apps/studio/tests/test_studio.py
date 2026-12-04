"""Studio: access, request flow, daily planner, night runner, cleanup and the private streaming endpoint."""

import datetime
import shutil
import sys
import tempfile
import types
from unittest import mock

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.studio import services
from apps.studio.models import JobStatus, Source, StudioSettings, TutorialTopic, VideoJob

User = get_user_model()
BASE = '/api/v1/studio/'
NIGHT = datetime.datetime(2026, 12, 1, 23, 0, tzinfo=datetime.timezone.utc)
DAY = datetime.datetime(2026, 12, 1, 12, 0, tzinfo=datetime.timezone.utc)
PLENTY = 10 ** 12


def make_user(matricule, role, modules=None):
    return User.objects.create_user(
        matricule=matricule, name=matricule, email=f'{matricule.lower()}@example.org', role=role,
        password='password123', is_license_paid=True, allowed_modules=modules or [])


def fake_engine(write_files=True, fail=None, calls=None):
    """A stand-in for ``studio_engine`` implementing the contract."""
    def run_job(spec, workdir, progress):
        if calls is not None:
            calls.append(spec)
        progress(10, 'Studying the app')
        progress(50, 'Recording')
        if fail:
            raise RuntimeError(fail)
        import os
        files = {}
        for key, name in (('laptop', 'laptop.mp4'), ('phone', 'phone.mp4'), ('thumbnail', 'thumb.jpg'),
                          ('captions', 'captions.srt')):
            if key in ('laptop', 'phone') and key not in spec['formats']:
                continue
            if write_files:
                with open(os.path.join(workdir, name), 'wb') as fh:
                    fh.write(b'0123456789' * 100)
            files[key] = name
        with open(os.path.join(workdir, 'notes.md'), 'w') as fh:
            fh.write('notes')
        return {'files': files, 'duration_seconds': 95, 'study_notes': 'notes.md'}
    mod = types.ModuleType('studio_engine')
    mod.run_job = run_job
    return mod


class StudioBase(TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        patcher = override_settings(MEDIA_ROOT=self.tmp + '/media', STUDIO_ROOT=self.tmp + '/studio_data')
        patcher.enable()
        self.addCleanup(patcher.disable)
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.topic = TutorialTopic.objects.get(slug='secondary-setup-school')

    def test_studio_files_are_never_inside_media_root(self):
        from pathlib import Path
        from django.conf import settings
        job = self.job()
        media = Path(settings.MEDIA_ROOT).resolve()
        path = services.job_dir(job.id).resolve()
        self.assertNotIn(media, path.parents)
        self.assertNotEqual(media, path)
        self.assertNotIn(media, Path(settings.STUDIO_ROOT).resolve().parents)

    def job(self, **kw):
        kw.setdefault('topic', self.topic)
        kw.setdefault('level', 'secondary')
        kw.setdefault('formats', ['laptop', 'phone'])
        return VideoJob.objects.create(**kw)


class AccessTests(APITestCase):
    def test_who_may_use_studio(self):
        ceo = make_user('CEO001', 'CEO')
        cto = make_user('CTO001', 'CTO')
        coo_no = make_user('COO001', 'COO')
        coo_other = make_user('COO003', 'COO', ['outreach'])
        coo_yes = make_user('COO002', 'COO', ['studio'])
        teacher = make_user('TCH001', 'TEACHER')
        for user, expected in ((ceo, 200), (cto, 200), (coo_yes, 200), (coo_no, 403), (coo_other, 403),
                               (teacher, 403)):
            self.client.force_authenticate(user)
            for url in ('topics/', 'jobs/', 'settings/'):
                self.assertEqual(self.client.get(BASE + url).status_code, expected, (user.role, url))
        self.client.force_authenticate(None)
        for url in ('topics/', 'jobs/', 'settings/'):
            self.assertEqual(self.client.get(BASE + url).status_code, 401)


class CatalogueAndRequestTests(StudioBase, APITestCase):
    def setUp(self):
        super().setUp()
        self.client.force_authenticate(make_user('CEO001', 'CEO'))

    def test_seeded_catalogue(self):
        topics = self.client.get(BASE + 'topics/').json()
        by_slug = {t['slug']: t for t in topics}
        self.assertEqual(by_slug['secondary-setup-school']['status'], 'ready')
        from studio_engine.topics.activities import entries
        self.assertEqual(len(topics), 14 + len({e['slug'] for e in entries()} - {'secondary-take-attendance', 'secondary-record-fees', 'primary-class-teacher-register', 'primary-enter-marks',
                                                                                                  'primary-generate-report-cards', 'primary-record-fees'}))  # seeded tutorials, activities and commercials
        hand_made = ['commercial-eduignite', 'commercial-fees-families', 'commercial-report-cards', 'commercial-school-records',
                     'commercial-teachers', 'secondary-principal-report-cards', 'secondary-setup-school', 'secondary-teacher-marks']
        self.assertEqual(sorted(t['slug'] for t in topics if t['status'] == 'ready'), sorted(set(hand_made) | {e['slug'] for e in entries()}))
        self.assertEqual([t['level'] for t in topics][:5], ['secondary'] * 5)

    def test_request_defaults_and_validation(self):
        r = self.client.post(BASE + 'jobs/', {'topic': 'secondary-setup-school'}, format='json')
        self.assertEqual(r.status_code, 201, r.content)
        body = r.json()
        self.assertEqual((body['status'], body['language'], body['formats'], body['source']),
                         ('queued', 'en', ['laptop', 'phone'], 'requested'))
        r = self.client.post(BASE + 'jobs/', {'topic': 'secondary-setup-school', 'language': 'fr',
                                              'formats': ['phone']}, format='json')
        self.assertEqual((r.status_code, r.json()['language'], r.json()['formats']), (201, 'fr', ['phone']))
        TutorialTopic.objects.create(slug='not-built-yet', level='secondary', title_en='x', title_fr='x', status='planned')
        for bad in ({'topic': 'not-built-yet'}, {'topic': 'nope'},
                    {'topic': 'secondary-setup-school', 'language': 'de'},
                    {'topic': 'secondary-setup-school', 'formats': ['tv']}):
            self.assertEqual(self.client.post(BASE + 'jobs/', bad, format='json').status_code, 400, bad)
        self.assertEqual(len(self.client.get(BASE + 'jobs/').json()['results']), 2)

    def test_run_now_only_for_ceo_and_cto(self):
        body = {'topic': 'secondary-setup-school', 'run_now': True}
        for matricule, role in (('CEO009', 'CEO'), ('CTO009', 'CTO')):
            self.client.force_authenticate(make_user(matricule, role))
            r = self.client.post(BASE + 'jobs/', body, format='json')
            self.assertEqual((r.status_code, r.json()['run_now']), (201, True))
        self.client.force_authenticate(make_user('COO009', 'COO', ['studio']))
        r = self.client.post(BASE + 'jobs/', body, format='json')
        self.assertEqual(r.status_code, 403)
        self.assertIn('CEO and CTO', r.json()['detail'])
        r = self.client.post(BASE + 'jobs/', {'topic': 'secondary-setup-school'}, format='json')
        self.assertEqual((r.status_code, r.json()['run_now']), (201, False))

    def test_default_language_comes_from_settings(self):
        self.client.patch(BASE + 'settings/', {'default_language': 'fr'}, format='json')
        r = self.client.post(BASE + 'jobs/', {'topic': 'secondary-setup-school'}, format='json')
        self.assertEqual(r.json()['language'], 'fr')

    def test_cancel_queued_and_delete(self):
        queued = self.job()
        r = self.client.post(f'{BASE}jobs/{queued.id}/cancel/')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()['status'], 'cancelled')
        self.assertEqual(self.client.post(f'{BASE}jobs/{queued.id}/cancel/').status_code, 409)
        running = self.job(status=JobStatus.RECORDING)
        self.assertEqual(self.client.post(f'{BASE}jobs/{running.id}/cancel/').status_code, 409)
        self.assertEqual(self.client.delete(f'{BASE}jobs/{running.id}/').status_code, 409)
        done = self.job(status=JobStatus.READY)
        services.job_dir(done.id).mkdir(parents=True)
        (services.job_dir(done.id) / 'x.mp4').write_bytes(b'x')
        self.assertEqual(self.client.delete(f'{BASE}jobs/{done.id}/').status_code, 204)
        self.assertFalse(services.job_dir(done.id).exists())
        self.assertFalse(VideoJob.objects.filter(pk=done.id).exists())

    def test_settings_patch(self):
        r = self.client.patch(BASE + 'settings/', {'daily_enabled': False}, format='json')
        self.assertEqual(r.status_code, 200)
        self.assertFalse(StudioSettings.load().daily_enabled)
        self.assertEqual(self.client.patch(BASE + 'settings/', {'night_start_hour': 30}, format='json').status_code, 400)


class PlannerTests(StudioBase):
    def test_exactly_one_auto_job_per_day(self):
        first = services.plan_daily(NIGHT)
        self.assertIsNotNone(first)
        self.assertEqual((first.source, first.language, first.topic.slug),
                         (Source.AUTO, 'en', 'secondary-setup-school'))
        VideoJob.objects.filter(pk=first.pk).update(created_at=NIGHT)
        self.assertIsNone(services.plan_daily(NIGHT + datetime.timedelta(minutes=30)))
        self.assertEqual(VideoJob.objects.filter(source=Source.AUTO).count(), 1)

    def test_disabled_makes_none(self):
        StudioSettings.objects.update_or_create(pk=1, defaults={'daily_enabled': False})
        self.assertIsNone(services.plan_daily(NIGHT))
        self.assertEqual(VideoJob.objects.count(), 0)

    def test_recently_produced_topic_is_skipped_and_language_follows_settings(self):
        StudioSettings.objects.update_or_create(pk=1, defaults={'default_language': 'fr'})
        job = services.plan_daily(NIGHT)
        self.assertEqual(job.language, 'fr')
        VideoJob.objects.filter(pk=job.pk).update(created_at=NIGHT - datetime.timedelta(days=1))
        # The same video (topic and language) is never planned again within two weeks.
        again = services.plan_daily(NIGHT)
        self.assertIsNotNone(again)
        self.assertNotEqual((again.topic_id, again.language), (job.topic_id, job.language))

    def test_every_day_is_a_different_video(self):
        seen = set()
        for day in range(1, 15):
            when = NIGHT + datetime.timedelta(days=day)
            job = services.plan_daily(when)
            self.assertIsNotNone(job)
            VideoJob.objects.filter(pk=job.pk).update(created_at=when)
            key = (job.topic.slug, str(job.language))
            self.assertNotIn(key, seen, f'{key} repeated on day {day}')
            seen.add(key)
        slugs = {k[0] for k in seen}
        self.assertTrue(any(x.startswith('commercial-') for x in slugs))
        self.assertIn('secondary-teacher-marks', slugs)
        self.assertEqual({k[1] for k in seen}, {'en', 'fr'})


@override_settings(STUDIO_MIN_FREE_GB=15)
class RunnerTests(StudioBase):
    def setUp(self):
        super().setUp()
        p = mock.patch.object(services, 'free_disk_bytes', return_value=PLENTY)
        self.disk = p.start()
        self.addCleanup(p.stop)

    def run_with(self, module, now=NIGHT):
        with mock.patch.dict(sys.modules, {'studio_engine': module}):
            return services.run_next(now)

    def test_nothing_runs_outside_the_window(self):
        job = self.job()
        calls = []
        self.assertEqual(self.run_with(fake_engine(calls=calls), DAY), 'outside-window')
        self.assertEqual(calls, [])
        job.refresh_from_db()
        self.assertEqual(job.status, JobStatus.QUEUED)

    def test_run_now_job_starts_in_the_daytime_but_a_normal_one_does_not(self):
        normal = self.job()
        calls = []
        self.assertEqual(self.run_with(fake_engine(calls=calls), DAY), 'outside-window')
        urgent = self.job(run_now=True)
        self.assertEqual(self.run_with(fake_engine(calls=calls), DAY), 'ran')
        self.assertEqual([c['job_id'] for c in calls], [str(urgent.id)])
        urgent.refresh_from_db()
        normal.refresh_from_db()
        self.assertEqual((urgent.status, normal.status), (JobStatus.READY, JobStatus.QUEUED))

    def test_run_now_still_obeys_the_lock_and_disk_guard(self):
        self.job(status=JobStatus.RECORDING, started_at=DAY - datetime.timedelta(minutes=5))
        urgent = self.job(run_now=True)
        calls = []
        self.assertEqual(self.run_with(fake_engine(calls=calls), DAY), 'busy')
        VideoJob.objects.exclude(pk=urgent.pk).update(status=JobStatus.READY)
        self.disk.return_value = 1024 ** 3
        self.assertEqual(self.run_with(fake_engine(calls=calls), DAY), 'low-disk')
        self.assertEqual(calls, [])
        urgent.refresh_from_db()
        self.assertEqual(urgent.status, JobStatus.QUEUED)

    def test_window_edges(self):
        cfg = StudioSettings.load()
        at = lambda h: datetime.datetime(2026, 12, 1, h, 0, tzinfo=datetime.timezone.utc)  # noqa: E731
        self.assertTrue(services.in_night_window(at(22), cfg))
        self.assertTrue(services.in_night_window(at(3), cfg))
        self.assertFalse(services.in_night_window(at(4), cfg))
        self.assertFalse(services.in_night_window(at(21), cfg))

    def test_success_with_fake_engine(self):
        job = self.job()
        calls = []
        self.assertEqual(self.run_with(fake_engine(calls=calls)), 'ran')
        job.refresh_from_db()
        self.assertEqual(job.status, JobStatus.READY)
        self.assertEqual(job.progress, 100)
        self.assertEqual(job.duration_seconds, 95)
        self.assertEqual(set(job.outputs), {'laptop', 'phone', 'thumbnail', 'captions', 'study_notes'})
        self.assertEqual(job.sizes['laptop'], 1000)
        self.assertEqual(job.expires_at - job.finished_at, datetime.timedelta(days=7))
        self.assertEqual(calls[0], {'job_id': str(job.id), 'kind': 'tutorial', 'topic_slug': 'secondary-setup-school',
                                    'level': 'secondary', 'language': 'en', 'formats': ['laptop', 'phone']})

    def test_engine_failure_marks_failed(self):
        job = self.job()
        self.assertEqual(self.run_with(fake_engine(fail='ffmpeg exploded')), 'ran')
        job.refresh_from_db()
        self.assertEqual((job.status, job.error), (JobStatus.FAILED, 'ffmpeg exploded'))
        self.assertIsNotNone(job.expires_at)

    def test_missing_files_fail_the_job(self):
        job = self.job()
        self.run_with(fake_engine(write_files=False))
        job.refresh_from_db()
        self.assertEqual(job.status, JobStatus.FAILED)

    def test_engine_not_installed(self):
        job = self.job()
        with mock.patch.dict(sys.modules, {'studio_engine': None}):  # makes the import raise ImportError
            self.assertEqual(services.run_next(NIGHT), 'ran')
        job.refresh_from_db()
        self.assertEqual((job.status, job.error), (JobStatus.FAILED, 'Video engine is not installed on this server'))

    def test_one_at_a_time_and_oldest_first(self):
        running = self.job(status=JobStatus.RECORDING, started_at=NIGHT - datetime.timedelta(minutes=30))
        queued = self.job()
        calls = []
        self.assertEqual(self.run_with(fake_engine(calls=calls)), 'busy')
        self.assertEqual(calls, [])
        running.refresh_from_db()
        queued.refresh_from_db()
        self.assertEqual((running.status, queued.status), (JobStatus.RECORDING, JobStatus.QUEUED))
        VideoJob.objects.filter(pk=running.pk).update(status=JobStatus.READY)
        newer = self.job()
        self.run_with(fake_engine(calls=calls))
        self.assertEqual(calls[0]['job_id'], str(queued.id))  # oldest first
        newer.refresh_from_db()
        self.assertEqual(newer.status, JobStatus.QUEUED)

    def test_disk_guard(self):
        job = self.job()
        self.disk.return_value = 14 * 1024 ** 3
        calls = []
        self.assertEqual(self.run_with(fake_engine(calls=calls)), 'low-disk')
        self.assertEqual(calls, [])
        job.refresh_from_db()
        self.assertEqual(job.status, JobStatus.QUEUED)
        self.disk.return_value = 16 * 1024 ** 3
        self.assertEqual(self.run_with(fake_engine()), 'ran')

    def test_stuck_job_is_failed_after_six_hours(self):
        stuck = self.job(status=JobStatus.RECORDING, started_at=NIGHT - datetime.timedelta(hours=6, minutes=1))
        fresh = self.job(status=JobStatus.RECORDING, started_at=NIGHT - datetime.timedelta(hours=5))
        self.assertEqual(services.fail_stuck_jobs(NIGHT), 1)
        stuck.refresh_from_db()
        fresh.refresh_from_db()
        self.assertEqual((stuck.status, fresh.status), (JobStatus.FAILED, JobStatus.RECORDING))

    def test_tasks_use_the_studio_queue(self):
        from apps.studio import tasks
        from config.celery import app
        for task in (tasks.plan_daily_video, tasks.run_next_video, tasks.cleanup_studio):
            self.assertEqual(task.queue, 'studio')
        for name in ('studio-plan-daily', 'studio-run-next', 'studio-cleanup'):
            self.assertEqual(app.conf.beat_schedule[name]['options']['queue'], 'studio')


class CleanupTests(StudioBase):
    def make_files(self, job):
        d = services.job_dir(job.id)
        d.mkdir(parents=True)
        (d / 'laptop.mp4').write_bytes(b'x')
        return d

    def test_deletes_expired_files_and_rows_keeps_younger(self):
        now = timezone.now()
        old = self.job(status=JobStatus.READY, finished_at=now - datetime.timedelta(days=8),
                       expires_at=now - datetime.timedelta(days=1))
        young = self.job(status=JobStatus.READY, finished_at=now - datetime.timedelta(days=6),
                         expires_at=now + datetime.timedelta(days=1))
        queued = self.job()
        old_dir, young_dir = self.make_files(old), self.make_files(young)
        orphan = services.studio_root() / 'not-a-job'
        orphan.mkdir()
        (orphan / 'junk').write_bytes(b'x')
        self.assertEqual(services.cleanup(now), (1, 1))
        self.assertFalse(old_dir.exists())
        self.assertFalse(orphan.exists())
        self.assertTrue(young_dir.exists())
        self.assertEqual(set(VideoJob.objects.values_list('pk', flat=True)), {young.pk, queued.pk})

    def test_failed_jobs_expire_too(self):
        job = self.job()
        services._finish(job, JobStatus.FAILED, timezone.now() - datetime.timedelta(days=8), error='x')
        services.cleanup(timezone.now())
        self.assertFalse(VideoJob.objects.filter(pk=job.pk).exists())


class StreamingTests(StudioBase, APITestCase):
    def setUp(self):
        super().setUp()
        self.job_ = self.job(status=JobStatus.READY, outputs={'laptop': 'laptop.mp4', 'phone': 'phone.mp4'})
        d = services.job_dir(self.job_.id)
        d.mkdir(parents=True)
        self.data = bytes(range(256)) * 4  # 1024 bytes
        (d / 'laptop.mp4').write_bytes(self.data)
        (d / 'phone.mp4').write_bytes(self.data[:100])
        self.url = f'{BASE}jobs/{self.job_.id}/stream/laptop/'

    @staticmethod
    def body(resp):
        return b''.join(resp.streaming_content)

    def test_full_and_range(self):
        self.client.force_authenticate(make_user('CEO001', 'CEO'))
        r = self.client.get(self.url)
        self.assertEqual((r.status_code, r['Accept-Ranges'], r['Content-Type']), (200, 'bytes', 'video/mp4'))
        self.assertEqual(self.body(r), self.data)
        r = self.client.get(self.url, HTTP_RANGE='bytes=100-199')
        self.assertEqual((r.status_code, r['Content-Range'], r['Content-Length']), (206, 'bytes 100-199/1024', '100'))
        self.assertEqual(self.body(r), self.data[100:200])
        r = self.client.get(self.url, HTTP_RANGE='bytes=1000-')
        self.assertEqual((r.status_code, self.body(r)), (206, self.data[1000:]))
        r = self.client.get(self.url, HTTP_RANGE='bytes=-24')
        self.assertEqual(self.body(r), self.data[-24:])
        self.assertEqual(self.client.get(self.url, HTTP_RANGE='bytes=5000-').status_code, 416)

    def test_download_is_an_attachment(self):
        self.client.force_authenticate(make_user('CEO001', 'CEO'))
        r = self.client.get(f'{BASE}jobs/{self.job_.id}/download/phone/')
        self.assertEqual(r.status_code, 200)
        self.assertIn('attachment', r['Content-Disposition'])
        self.assertEqual(self.body(r), self.data[:100])

    def test_denied_without_the_module(self):
        for user in (make_user('COO001', 'COO'), make_user('TCH001', 'TEACHER')):
            self.client.force_authenticate(user)
            self.assertEqual(self.client.get(self.url).status_code, 403)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url).status_code, 401)
        self.assertEqual(self.client.get(self.url + '?t=garbage').status_code, 401)

    def test_assigned_executive_and_signed_token(self):
        coo = make_user('COO002', 'COO', ['studio'])
        self.client.force_authenticate(coo)
        self.assertEqual(self.client.get(self.url).status_code, 200)
        token = self.client.post(f'{BASE}jobs/{self.job_.id}/token/').json()['token']
        self.client.force_authenticate(None)
        r = self.client.get(self.url + f'?t={token}', HTTP_RANGE='bytes=0-9')
        self.assertEqual(r.status_code, 206)
        # The token is re-checked against the module: unassigning the executive revokes it.
        User.objects.filter(pk=coo.pk).update(allowed_modules=[])
        self.assertEqual(self.client.get(self.url + f'?t={token}').status_code, 403)

    def test_unfinished_job_and_unknown_kind_are_404(self):
        self.client.force_authenticate(make_user('CEO001', 'CEO'))
        queued = self.job()
        self.assertEqual(self.client.get(f'{BASE}jobs/{queued.id}/stream/laptop/').status_code, 404)
        self.assertEqual(self.client.get(f'{BASE}jobs/{self.job_.id}/stream/../').status_code, 404)
        self.assertEqual(self.client.get(f'{BASE}jobs/{self.job_.id}/stream/captions/').status_code, 404)

    def test_public_media_path_never_serves_studio_files(self):
        r = self.client.get(f'/media/studio/{self.job_.id}/laptop.mp4')
        self.assertEqual(r.status_code, 404)
