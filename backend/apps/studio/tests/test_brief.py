"""Free-text requests: what the Studio understands, and that confirming queues the right jobs."""

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from apps.studio import brief
from apps.studio.models import TutorialTopic, VideoJob

User = get_user_model()
BASE = '/api/v1/studio/brief/'


def ids(plan):
    return [c['id'] for c in plan['chapters']]


class InterpretTests(APITestCase):
    def test_focus_duration_language_and_formats(self):
        plan = brief.interpret('Make a 3 minute tutorial in English for TikTok about sections and classes, then subjects '
                               'and coefficients. Do not cover account creation.')
        self.assertEqual(plan['kind'], 'tutorial')
        self.assertEqual(plan['languages'], ['en'])
        self.assertEqual(plan['formats'], ['phone'])
        self.assertEqual(plan['target_seconds'], 180)
        self.assertEqual(ids(plan), ['structure', 'subjects'])
        self.assertTrue(plan['prerequisites'])          # the earlier chapters run behind the scenes
        self.assertTrue(plan['can_run'])

    def test_french_prompt_and_both_languages(self):
        plan = brief.interpret("Fais un tutoriel de 2 minutes sur l'inscription des élèves et des enseignants en français et en anglais")
        self.assertEqual(plan['languages'], ['en', 'fr'])
        self.assertEqual(ids(plan), ['people'])
        self.assertEqual(plan['target_seconds'], 120)

    def test_exclusion_removes_a_chapter(self):
        plan = brief.interpret('Complete tutorial of the whole onboarding, do not cover subjects.')
        self.assertNotIn('subjects', ids(plan))
        self.assertIn('structure', ids(plan))

    def test_commercial_is_fixed_length_and_not_focused(self):
        plan = brief.interpret('A 20 second commercial in French for TikTok about subjects and coefficients')
        self.assertEqual(plan['kind'], 'commercial')
        self.assertEqual(plan['languages'], ['fr'])
        self.assertEqual(plan['chapters'], [])
        self.assertTrue(plan['warnings'])

    def test_activity_request_picks_its_page_tour(self):
        plan = brief.interpret('A tutorial on how to collect school fees and print receipts')
        self.assertTrue(plan['can_run'])
        self.assertEqual(plan['topic_slug'], 'secondary-record-fees')
        self.assertEqual(plan['activity_slugs'], ['secondary-record-fees'])

    def test_french_activity_request(self):
        plan = brief.interpret("Un tutoriel en français sur comment faire l'appel des présences", ui_language='fr')
        self.assertEqual(plan['topic_slug'], 'secondary-take-attendance')
        self.assertEqual(plan['languages'], ['fr'])

    def test_several_activities_make_one_video_each(self):
        plan = brief.interpret('Tutorials on the library and on the timetable')
        self.assertEqual(sorted(plan['activity_slugs']), ['secondary-library', 'secondary-timetable'])
        self.assertEqual(plan['jobs'], 2)

    def test_offline_is_still_not_recordable(self):
        plan = brief.interpret('A tutorial about working offline without internet')
        self.assertFalse(plan['can_run'])

    def test_unknown_duration_and_explicit_overrides(self):
        plan = brief.interpret('tutorial on teachers', language='fr', formats=['laptop'], duration_minutes=5)
        self.assertEqual(plan['languages'], ['fr'])
        self.assertEqual(plan['formats'], ['laptop'])
        self.assertEqual(plan['target_seconds'], 300)

    def test_duration_parser(self):
        self.assertEqual(brief.parse_duration('about 90 seconds'), 90)
        self.assertEqual(brief.parse_duration('2.5 minutes'), 150)
        self.assertEqual(brief.parse_duration('durée de 4 minutes'), 240)
        self.assertIsNone(brief.parse_duration('no length given'))

    def test_samples_run_cleanly(self):
        for lang, items in brief.SAMPLE_PROMPTS.items():
            for item in items:
                plan = brief.interpret(item['prompt'], ui_language=lang)
                self.assertTrue(plan['can_run'], item['title'])


class BriefEndpointTests(APITestCase):
    def setUp(self):
        self.ceo = User.objects.create_user(matricule='BRIEFCEO1', name='C', email='ceo.brief@example.org', role='CEO',
                                            password='password123', is_license_paid=True)
        TutorialTopic.objects.update_or_create(slug='secondary-setup-school', defaults=dict(
            level='secondary', title_en='Setup', title_fr='Config', status='ready'))
        self.client.force_authenticate(self.ceo)

    def test_preview_queues_nothing(self):
        r = self.client.post(BASE + 'preview/', {'prompt': 'tutorial about subjects and coefficients, 2 minutes'}, format='json')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(VideoJob.objects.count(), 0)

    def test_create_one_job_per_language_and_keeps_the_brief(self):
        r = self.client.post(BASE, {'prompt': 'tutorial about subjects and coefficients in english and french'}, format='json')
        self.assertEqual(r.status_code, 201, r.data)
        jobs = VideoJob.objects.order_by('language')
        self.assertEqual([j.language for j in jobs], ['en', 'fr'])
        self.assertEqual([c['id'] for c in jobs[0].brief['chapters']], ['subjects'])

    def test_unrecordable_request_is_refused(self):
        r = self.client.post(BASE, {'prompt': 'tutorial on how to work offline without internet'}, format='json')
        self.assertEqual(r.status_code, 422)
        self.assertEqual(VideoJob.objects.count(), 0)

    def test_activity_request_queues_one_job_per_activity_and_language(self):
        r = self.client.post(BASE, {'prompt': 'tutorials on attendance and on the library in english and french'}, format='json')
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(VideoJob.objects.count(), 4)
        self.assertEqual({j.topic.slug for j in VideoJob.objects.all()}, {'secondary-take-attendance', 'secondary-library'})
        self.assertEqual(VideoJob.objects.first().brief['chapters'], [])

    def test_run_now_is_founders_only_and_samples_are_served(self):
        self.assertEqual(self.client.get(BASE + 'sample/').status_code, 200)
        r = self.client.post(BASE, {'prompt': 'tutorial about teachers', 'run_now': True}, format='json')
        self.assertEqual(r.status_code, 201)
        self.assertTrue(VideoJob.objects.get().run_now)


class SamplePromptShapeTests(APITestCase):
    def test_sample_prompts_mean_what_they_say(self):
        en = {i['title']: brief.interpret(i['prompt']) for i in brief.SAMPLE_PROMPTS['en']}
        focused = en['Focused tutorial with a time limit']
        self.assertEqual(ids(focused), ['structure', 'subjects'])
        full = en['Full onboarding in both languages']
        self.assertEqual(len(full['chapters']), 7)
        self.assertEqual(full['languages'], ['en', 'fr'])
        fr = brief.interpret(brief.SAMPLE_PROMPTS['fr'][0]['prompt'], ui_language='fr')
        self.assertEqual(ids(fr), ['structure', 'subjects'])     # the principal is the audience, not a chapter

    def test_activity_sample_prompts_pick_the_right_pages(self):
        plan = brief.interpret(brief.SAMPLE_PROMPTS['en'][2]['prompt'])
        self.assertEqual(set(plan['activity_slugs']), {'secondary-take-attendance', 'secondary-record-fees'})
        self.assertEqual(plan['jobs'], 4)           # two activities in two languages

    def test_hand_written_tutorials_are_found_by_their_words(self):
        self.assertEqual(brief.interpret('how a teacher enters marks')['topic_slug'], 'secondary-teacher-marks')
        self.assertEqual(brief.interpret('tutoriel sur les bulletins')['topic_slug'], 'secondary-principal-report-cards')

    def test_range_fills_the_chapters_between(self):
        plan = brief.interpret('tutorial from the sections and classes to the teachers and students')
        self.assertEqual(ids(plan), ['structure', 'subjects', 'people'])
