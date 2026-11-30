import pytest

from studio_engine import captions, script
from studio_engine.errors import StudioError
from studio_engine.topics import known_slugs, load_topic
from studio_engine.voice import word_times


def words(text, start=0.0, step=0.3):
    out, t = [], start
    for w in text.split():
        out.append((w, t, t + step))
        t += step
    return out


def test_word_times_cover_the_sentence_in_order():
    wt = word_times('Open the page, then press Submit.', 1.0, 4.0)
    assert wt[0][1] == 1.0 and abs(wt[-1][2] - 4.0) < 0.01
    assert all(a[2] <= b[1] + 1e-6 for a, b in zip(wt, wt[1:]))
    assert wt[2][2] - wt[2][1] > 0


def test_chunks_split_at_punctuation_and_limits():
    blocks = captions.chunk_words(words('First, type the name. Then choose the role from the list of ten roles shown here.'))
    assert all(len(b) <= 10 for b in blocks)
    assert blocks[0][-1][0] == 'First,' or blocks[0][-1][0].endswith(('.', ','))


def test_srt_format_and_monotonic_times():
    sentences = [{'words': words('Hello there. Welcome.', 0.5)}]
    blocks = captions.build_blocks(sentences)
    srt = captions.to_srt(blocks)
    assert srt.startswith('1\n00:00:00,500 --> ')
    starts = [b['start'] for b in blocks]
    assert starts == sorted(starts)
    assert all(a['end'] <= b['start'] for a, b in zip(blocks, blocks[1:]))


def test_ass_has_highlight_and_lower_third():
    blocks = captions.build_blocks([{'words': words('Press the button now.', 1.0)}])
    ass = captions.to_ass(blocks, width=1920, height=1080, form='laptop', lower_thirds=[(2.0, 7.0, 3, 'Sections')])
    assert '\\kf' in ass and 'PlayResX: 1920' in ass and '03   Sections' in ass
    phone = captions.to_ass(blocks, width=1080, height=1920, form='phone')
    assert 'PlayResY: 1920' in phone


def test_split_sentences_keeps_abbreviation_free_text():
    assert script.split_sentences('One thing. Two things! Three?') == ['One thing.', 'Two things!', 'Three?']


@pytest.mark.parametrize('lang', ['en', 'fr'])
def test_template_script_covers_every_step_and_chapter(lang):
    topic = load_topic('secondary-setup-school')
    s = script.template_script(topic, lang)
    ids = [st['id'] for c in s['chapters'] for st in c['steps']]
    assert ids == [st.id for st in topic.steps]
    assert [c['id'] for c in s['chapters']] == [c.id for c in topic.chapters]
    assert 300 < s['words'] < 3000
    assert s['estimated_narration_seconds'] < 20 * 60
    assert all(st['text'].strip() for c in s['chapters'] for st in c['steps'])


def test_french_is_really_french():
    topic = load_topic('secondary-setup-school')
    fr = script.template_script(topic, 'fr')
    text = ' '.join(st['text'] for c in fr['chapters'] for st in c['steps'])
    assert ' le ' in text and ' les ' in text and 'proviseur' in text


def test_script_over_twenty_minutes_is_refused():
    long_text = 'This sentence is exactly eight words long. ' * 400
    with pytest.raises(StudioError):
        script.finalise({'chapters': [{'steps': [{'id': 'a', 'text': long_text}]}]})


def test_llm_polish_is_optional(monkeypatch):
    monkeypatch.delenv('GEMINI_API_KEY', raising=False)
    monkeypatch.delenv('GROQ_API_KEY', raising=False)
    topic = load_topic('secondary-setup-school')
    base = script.template_script(topic, 'en')
    assert script.polish_with_llm(base, {}, 'en')['source'] == 'template'


def test_llm_polish_falls_back_on_bad_answers(monkeypatch):
    monkeypatch.setenv('GROQ_API_KEY', 'x')
    monkeypatch.delenv('GEMINI_API_KEY', raising=False)
    monkeypatch.setattr(script, '_ask_llm', lambda p, q: '{"request-open": "ok"}')   # far too short: rejected
    topic = load_topic('secondary-setup-school')
    base = script.template_script(topic, 'en')
    out = script.polish_with_llm(base, {}, 'en')
    assert out['source'] == 'template'


def test_unknown_topic_is_a_clear_error():
    with pytest.raises(StudioError):
        load_topic('nope')
    assert 'secondary-setup-school' in known_slugs()
