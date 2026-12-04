"""Every activity of the catalog is a valid tutorial: unique slug, real page, both languages, and a seeded ready topic."""
import os

from django.conf import settings
from django.test import TestCase

from apps.studio.models import TopicStatus, TutorialTopic
from studio_engine.topics import known_slugs, load_topic
from studio_engine.topics.activities import entries

ROOT = os.path.dirname(settings.BASE_DIR)


class CatalogTests(TestCase):
    def test_slugs_are_unique_and_known(self):
        slugs = [e['slug'] for e in entries()]
        self.assertEqual(len(slugs), len(set(slugs)))
        self.assertTrue(set(slugs) <= set(known_slugs()))
        self.assertGreaterEqual(len(slugs), 35)

    def test_each_entry_builds_a_complete_bilingual_topic(self):
        for e in entries():
            topic = load_topic(e['slug'])
            self.assertTrue(topic.steps and topic.chapters, e['slug'])
            for step in topic.steps:
                self.assertTrue(step.narration['en'].strip() and step.narration['fr'].strip(), (e['slug'], step.id))
            self.assertNotEqual(topic.title['en'], topic.title['fr'], e['slug'])
            self.assertEqual(topic.steps[0].ops[0]['op'], 'login')

    def test_each_page_exists_in_the_app(self):
        for e in entries():
            page = os.path.join(ROOT, 'apps', 'website', 'src', 'app', *e['path'].strip('/').split('/'), 'page.tsx')
            self.assertTrue(os.path.exists(page), page)

    def test_every_activity_is_seeded_ready(self):
        for e in entries():
            row = TutorialTopic.objects.get(slug=e['slug'])
            self.assertEqual(row.status, TopicStatus.READY)
            self.assertEqual(row.level, e['level'])
