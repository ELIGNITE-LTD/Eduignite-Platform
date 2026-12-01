from studio_engine import cards, script
from studio_engine.pipeline import validate_spec
from studio_engine.topics import known_slugs, load_topic


def test_commercial_topic_is_registered_and_short():
    assert 'commercial-eduignite' in known_slugs()
    topic = load_topic('commercial-eduignite')
    assert topic.style == 'commercial'
    for lang in ('en', 'fr'):
        s = script.template_script(topic, lang)
        assert s['estimated_narration_seconds'] <= 75, 'a commercial must stay short'
        assert topic.cta[lang][0]


def test_commercial_spec_is_accepted():
    lang, formats = validate_spec({'job_id': 'x', 'kind': 'commercial', 'topic_slug': 'commercial-eduignite',
                                   'language': 'en', 'formats': ['laptop', 'phone']})
    assert (lang, formats) == ('en', ['laptop', 'phone'])


def test_beat_card_shows_problem_and_answer():
    html = cards.beat_html(1920, 1080, 'The problem', 'Lost marks', 'Enter once')
    assert 'Lost marks' in html and 'Enter once' in html and 'The problem' in html
