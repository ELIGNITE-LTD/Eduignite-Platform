import numpy as np
import pytest

from studio_engine import audio, edit
from studio_engine.locators import fill_vars, pick, pattern, split_spec
from studio_engine.pipeline import validate_spec
from studio_engine.errors import StudioError


def test_loudness_target_and_two_pass_filter():
    first = audio.loudnorm_filter()
    assert 'I=-16' in first and 'TP=-1.5' in first and 'print_format=json' in first
    second = audio.loudnorm_filter({'input_i': '-20.1', 'input_tp': '-3.0', 'input_lra': '5.0', 'input_thresh': '-30.5', 'target_offset': '0.2'})
    assert 'measured_I=-20.1' in second and 'linear=true' in second


def test_parse_loudnorm_json():
    err = 'blah\n{\n "input_i" : "-19.00",\n "input_tp" : "-2.0",\n "input_lra" : "4.0",\n "input_thresh" : "-29",\n "target_offset" : "0.1"\n}\n'
    assert audio.parse_loudnorm_json(err)['input_i'] == '-19.00'
    with pytest.raises(ValueError):
        audio.parse_loudnorm_json('nothing')


def test_voice_chain_is_studio_like():
    chain = audio.voice_chain()
    assert chain.startswith('highpass=') and 'acompressor' in chain and chain.endswith('limit=0.9')


def test_music_is_ducked_by_the_voice():
    graph = audio.mix_graph()
    assert 'sidechaincompress' in graph and '[vsc]' in graph and 'amix=inputs=3' in graph
    assert graph.count('asplit=2') == 1            # the voice feeds both the mix and the sidechain


def test_generated_assets_are_sane_and_original():
    for clip in (audio.sfx_click(), audio.sfx_whoosh(), audio.sfx_chime()):
        assert clip.dtype == np.float32 and 0.2 < np.max(np.abs(clip)) <= 1.0
    m = audio.music(20)
    assert len(m) == 20 * audio.SR and np.max(np.abs(m)) <= 1.0 and np.std(m) > 0.01


def test_place_puts_clips_at_times():
    track = audio.place([(1.0, np.ones(10, np.float32), 0.5)], 2.0)
    i = int(1.0 * audio.SR)
    assert track[i] == 0.5 and track[i - 1] == 0 and len(track) == 2 * audio.SR


def test_ffmpeg_runs_at_low_priority():
    cmd = edit.ffmpeg_cmd(['-i', 'a'])
    assert cmd[:3] == ['nice', '-n', '19'] and '-threads' in cmd and cmd[cmd.index('-threads') + 1] == '2'


def test_dead_time_is_cut_but_arrival_is_kept():
    segs = edit.kept_segments(20.0, [(2.0, 8.0), (10.0, 10.3)])
    assert segs == [(0.0, 2.0), (7.5, 20.0)]          # last 0.5 s of the wait stays; a 0.3 s wait is left alone
    tm = edit.TimeMap(segs)
    assert abs(tm.total - 14.5) < 1e-9
    assert abs(tm.rec_to_out(7.5) - 2.0) < 1e-9 and abs(tm.out_to_rec(2.0) - 7.5) < 1e-9
    assert tm.rec_to_out(5.0) == 2.0                  # inside the cut: snaps to the cut point


def test_camera_zooms_on_target_and_releases():
    focus = [{'t': 2.0, 'x': 300, 'y': 300, 'w': 400, 'h': 50}]
    steps = [{'end': 6.0}]
    kf = edit.camera_keyframes(focus, steps, 1536, 864, max_zoom=1.35, width_share=0.42)
    cx, cy, z = edit.camera_at(kf, 3.5)
    assert 1.2 < z <= 1.35 and abs(cx - 500) < 5
    assert edit.camera_at(kf, 8.0)[2] == pytest.approx(1.0)
    assert edit.camera_at(kf, 0.5)[2] == 1.0
    assert all(1.0 <= k[3] <= 1.35 for k in kf)


def test_camera_commands_one_line_per_change(tmp_path):
    kf = edit.camera_keyframes([{'t': 1.0, 'x': 100, 'y': 100, 'w': 300, 'h': 40}], [{'end': 4.0}], 1536, 864, max_zoom=1.35, width_share=0.42)
    p = tmp_path / 'c.cmd'
    edit.write_camera_commands(p, kf, edit.TimeMap([(0.0, 6.0)]), 1536, 864, 1920, 1080)
    text = p.read_text()
    assert 'scale@z w' in text and 'crop@c x' in text and text.count('\n') > 20


def test_timeline_plan_overlaps_by_the_crossfade():
    plan = edit.plan_timeline([0.0, 30.0, 70.0], 100.0, 3)
    kinds = [c['kind'] for c in plan['clips']]
    assert kinds == ['intro', 'card', 'content', 'card', 'content', 'card', 'content', 'outro']
    for a, b in zip(plan['clips'], plan['clips'][1:]):
        assert b['start'] == pytest.approx(a['start'] + a['dur'] - edit.XFADE)
    contents = [c for c in plan['clips'] if c['kind'] == 'content']
    assert [c['dur'] for c in contents] == [30.0, 40.0, 30.0]


def test_locator_spec_language():
    assert split_spec('dlg>css:input[type=email]@2') == (True, 'css', 'input[type=email]', 2)
    assert pattern('=Add|Ajouter').search('Ajouter') and not pattern('=Add|Ajouter').search('Add subjects')
    assert pick({'en': 'a', 'fr': 'b'}, 'fr') == 'b'
    assert fill_vars('x {matricule}', {'matricule': 'CBB1'}) == 'x CBB1'
    with pytest.raises(KeyError):
        fill_vars('{nope}', {})


def test_spec_validation():
    ok = {'job_id': 'j', 'kind': 'tutorial', 'topic_slug': 's', 'language': 'fr', 'formats': ['laptop', 'phone', 'phone']}
    assert validate_spec(ok) == ('fr', ['laptop', 'phone'])
    for bad in ({**ok, 'language': 'de'}, {**ok, 'formats': []}, {**ok, 'formats': ['tv']}, {**ok, 'kind': 'x'}):
        with pytest.raises(StudioError):
            validate_spec(bad)
