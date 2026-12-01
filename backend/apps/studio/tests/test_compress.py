"""Compressing videos: the engine, a Studio job, and any uploaded video of the app."""

import shutil
import subprocess
import tempfile
from pathlib import Path
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.studio import services
from apps.studio.models import JobStatus, TutorialTopic, VideoJob
from core import video_compress

User = get_user_model()


def make_video(path: Path, seconds=3, size='1280x720'):
    """A heavy-ish test video: noise makes the original large, so there is a real saving to find."""
    subprocess.run([
        'ffmpeg', '-y', '-loglevel', 'error', '-f', 'lavfi', '-i', f'testsrc2=size={size}:rate=25:duration={seconds}',
        '-f', 'lavfi', '-i', f'sine=frequency=440:duration={seconds}', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '10',
        '-c:a', 'aac', '-shortest', str(path)], check=True)


def founder(matricule='CMP-CEO', role='CEO'):
    return User.objects.create_user(matricule=matricule, name=matricule, email=f'{matricule.lower()}@example.org', role=role,
                                    password='password123', is_license_paid=True)


class EngineTests(TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, True)

    def test_a_heavy_video_becomes_much_lighter_and_keeps_its_length(self):
        src = self.dir / 'a.mp4'
        make_video(src)
        out = self.dir / 'a-light.mp4'
        result = video_compress.compress_file(src, out)
        self.assertTrue(result.replaced)
        self.assertGreater(result.saved_percent, 50)
        self.assertAlmostEqual(video_compress.probe(out)['duration'], video_compress.probe(src)['duration'], delta=0.6)
        self.assertEqual(video_compress.probe(out)['width'], 1280)

    def test_an_already_light_video_is_left_alone(self):
        src = self.dir / 'light.mp4'
        make_video(src)
        once = self.dir / 'once.mp4'
        video_compress.compress_file(src, once)
        again = video_compress.compress_file(once, self.dir / 'twice.mp4')
        self.assertFalse(again.replaced)
        self.assertFalse((self.dir / 'twice.mp4').exists())

    def test_a_file_that_is_not_a_video_is_refused_in_plain_words(self):
        bad = self.dir / 'x.mp4'
        bad.write_bytes(b'not a video')
        with self.assertRaises(video_compress.CompressError):
            video_compress.compress_file(bad, self.dir / 'y.mp4')

    def test_in_place_keeps_the_name(self):
        src = self.dir / 'keep.mp4'
        make_video(src)
        before = src.stat().st_size
        result = video_compress.compress_in_place(src)
        self.assertTrue(result.replaced)
        self.assertLess(src.stat().st_size, before)
        self.assertEqual(sorted(p.name for p in self.dir.iterdir()), ['keep.mp4'])


class StudioJobTests(APITestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.root, True)
        self.ceo = founder()
        topic = TutorialTopic.objects.first()
        self.job = VideoJob.objects.create(topic=topic, level=topic.level, language='en', formats=['laptop', 'phone'],
                                           status=JobStatus.READY, finished_at=timezone.now())
        folder = self.root / str(self.job.id)
        folder.mkdir()
        make_video(folder / 'laptop.mp4')
        make_video(folder / 'phone.mp4', size='720x1280')
        self.job.outputs = {'laptop': 'laptop.mp4', 'phone': 'phone.mp4'}
        self.job.sizes = {'laptop': (folder / 'laptop.mp4').stat().st_size, 'phone': (folder / 'phone.mp4').stat().st_size}
        self.job.save()
        self.settings = override_settings(STUDIO_ROOT=str(self.root))
        self.settings.enable()
        self.addCleanup(self.settings.disable)
        cache.clear()

    def test_compress_job_points_the_job_at_the_light_files(self):
        before = dict(self.job.sizes)
        services.compress_job(self.job.id)
        self.job.refresh_from_db()
        for kind in ('laptop', 'phone'):
            self.assertEqual(self.job.compression[kind]['state'], 'done')
            self.assertLess(self.job.sizes[kind], before[kind] * 0.5)
            self.assertTrue(self.job.outputs[kind].endswith('-light.mp4'))
            self.assertTrue((self.root / str(self.job.id) / self.job.outputs[kind]).is_file())

    def test_the_button_endpoint_queues_it_and_the_job_lists_the_state(self):
        self.client.force_authenticate(self.ceo)
        with mock.patch('apps.studio.tasks.compress_job_task.delay') as queued:
            res = self.client.post(f'/api/v1/studio/jobs/{self.job.id}/compress/', {}, format='json')
        self.assertEqual(res.status_code, 202)
        self.assertEqual(res.data['compression']['laptop']['state'], 'waiting')
        queued.assert_called_once()

    def test_downloads_can_be_resumed_with_a_range(self):
        self.client.force_authenticate(self.ceo)
        res = self.client.get(f'/api/v1/studio/jobs/{self.job.id}/download/laptop/', HTTP_RANGE='bytes=10-19')
        self.assertEqual(res.status_code, 206)
        self.assertEqual(res['Content-Range'].split('/')[0], 'bytes 10-19')
        self.assertEqual(len(b''.join(res.streaming_content)), 10)

    def test_a_job_still_rendering_cannot_be_compressed(self):
        VideoJob.objects.filter(pk=self.job.pk).update(status=JobStatus.RECORDING)
        self.client.force_authenticate(self.ceo)
        res = self.client.post(f'/api/v1/studio/jobs/{self.job.id}/compress/', {}, format='json')
        self.assertEqual(res.status_code, 400)


class UploadedVideoTests(APITestCase):
    def setUp(self):
        self.media = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.media, True)
        s = override_settings(MEDIA_ROOT=str(self.media), MEDIA_URL='/media/')
        s.enable()
        self.addCleanup(s.disable)
        (self.media / 'community').mkdir()
        make_video(self.media / 'community' / 'clip.mp4')
        (self.media / 'secret.txt').write_text('x')
        self.ceo = founder()
        cache.clear()

    def test_only_founders(self):
        self.client.force_authenticate(founder('CMP-T', 'TEACHER'))
        res = self.client.post('/api/v1/platform/media/compress/', {'url': 'https://x/media/community/clip.mp4'}, format='json')
        self.assertEqual(res.status_code, 403)

    def test_it_never_leaves_the_media_folder_or_touches_other_file_types(self):
        self.client.force_authenticate(self.ceo)
        for url in ('https://x/media/../secret.txt', 'https://x/media/secret.txt', 'https://x/other/clip.mp4', 'https://youtu.be/abc'):
            res = self.client.post('/api/v1/platform/media/compress/', {'url': url}, format='json')
            self.assertEqual(res.status_code, 400, url)

    def test_an_uploaded_video_is_compressed_in_place(self):
        self.client.force_authenticate(self.ceo)
        path = self.media / 'community' / 'clip.mp4'
        before = path.stat().st_size
        with mock.patch('apps.platform.media_compress.compress_media_task.delay', side_effect=lambda p: __import__('apps.platform.media_compress', fromlist=['x']).compress_media_task(p)):
            res = self.client.post('/api/v1/platform/media/compress/', {'url': 'https://eduignite.online/media/community/clip.mp4'}, format='json')
        self.assertEqual(res.status_code, 202)
        state = self.client.get('/api/v1/platform/media/compress/', {'url': 'https://eduignite.online/media/community/clip.mp4'}).data
        self.assertEqual(state['state'], 'done')
        self.assertLess(path.stat().st_size, before * 0.5)
