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
