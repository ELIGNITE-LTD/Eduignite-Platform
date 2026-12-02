import re

from studio_engine.motion import commercial, render
from studio_engine.pipeline import validate_spec


def _narr(text):
    sents = [s for s in re.split(r'(?<=[.!?])\s+', text) if s]
    t, out = 0.12, []
    for s in sents:
        d = len(s.split()) / 2.6
        out.append({'start': t, 'end': t + d, 'words': []})
        t += d + .3
    return {'duration': t, 'sentences': out}


def _plan(lang, form):
    narr = {sc['id']: _narr(sc['vo'][lang]) for sc in commercial.SCENES}
    clips = {f'{c}_{f}': [[0.0, 'file:///x.jpg']] for c in commercial.CLIPS for f in 'pl'}
    return commercial.build_plan(lang, form, narr, clips, 'test')


def test_both_languages_have_every_line_and_stay_short():
    for lang in ('en', 'fr'):
        plan, starts = _plan(lang, 'laptop')
        assert 55 <= plan['total'] <= 85, plan['total']
        assert [s['id'] for s in plan['scenes']] == [sc['id'] for sc in commercial.SCENES]
        ends = [s['start'] + s['dur'] for s in plan['scenes']]
        assert all(abs(a - b['start']) < 0.01 for a, b in zip(ends, plan['scenes'][1:])), 'scenes must be contiguous'
        for s in plan['scenes']:
            if s['type'] == 'feature':
                assert s['chips'] and len(s['chips']) == len(s['chipTimes']) and s['benefit'] and s['problem']
                assert all(d['clip'] in plan['clips'] for d in s['devices'])
        assert starts['cta'] > starts['hook']


def test_hook_cues_are_increasing_and_inside_the_scene():
    plan, _ = _plan('en', 'phone')
    hook = plan['scenes'][0]
    assert hook['cues'] == sorted(hook['cues']) and hook['cues'][-1] < hook['dur']
    assert (plan['W'], plan['H']) == (1080, 1920)


def test_every_clip_a_scene_needs_is_recorded():
    needed = {c for sc in commercial.SCENES for _, c in sc.get('devices', [])} | {'dash'}
    assert needed <= set(commercial.CLIPS)


def test_stage_html_embeds_plan_and_is_self_contained():
    plan, _ = _plan('fr', 'laptop')
    html = render.build_html(plan)
    assert 'window.PLAN=' in html and 'function seek' not in html[:100] and 'window.seek' in html
    assert 'http://' not in html.replace('http://www.w3.org', '')


def test_commercial_spec_is_accepted():
    assert validate_spec({'job_id': 'x', 'kind': 'commercial', 'topic_slug': commercial.SLUG, 'language': 'fr',
                          'formats': ['laptop', 'phone']}) == ('fr', ['laptop', 'phone'])


def test_every_commercial_script_builds_a_plan_in_both_languages():
    import pytest
    for slug in commercial.slugs():
        script = commercial.get_script(slug)
        assert script.THUMB in script.CLIPS, slug
        for sc in script.SCENES:
            for _, clip in sc.get('devices', []):
                assert clip in commercial.CLIPS, (slug, clip)
        for lang in ('en', 'fr'):
            for form in ('laptop', 'phone'):
                narr = {sc['id']: _narr(sc['vo'][lang]) for sc in script.SCENES}
                clips = {f'{c}_{f}': [[0.0, 'file:///x.jpg']] for c in commercial.CLIPS for f in 'pl'}
                plan, starts = commercial.build_plan(lang, form, narr, clips, 'test', script.SCENES)
                assert [s['id'] for s in plan['scenes']] == [sc['id'] for sc in script.SCENES]
                assert 25 < plan['total'] < 90, (slug, lang, plan['total'])
    with pytest.raises(KeyError):
        commercial.get_script('commercial-nope')


def test_new_tutorials_are_registered_and_bilingual():
    from studio_engine.topics import known_slugs, load_topic
    for slug in ('secondary-teacher-marks', 'secondary-principal-report-cards'):
        assert slug in known_slugs()
        topic = load_topic(slug)
        for step in topic.steps:
            assert step.narration['en'] and step.narration['fr'] and step.narration['fr'] != step.narration['en'], step.id
