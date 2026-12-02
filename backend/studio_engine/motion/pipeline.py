"""The motion commercial job: FOOTAGE (real app, both devices) -> VOICE -> STAGE render (3D motion graphics) -> AUDIO -> captions -> mux.

Two outputs, both from the same recording and script: 'laptop' = YouTube (16:9) and 'phone' = TikTok (9:16).
"""
from __future__ import annotations

import asyncio
import json
import shutil
import subprocess
import time
from pathlib import Path

import numpy as np

from .. import audio, captions, study, voice
from ..browser import reset_demo
from ..config import Config
from ..errors import StudioError
from ..resources import lower_priority, require_free_disk, wipe
from . import commercial, footage, render

SOURCES = [
    'apps/website/src/app/dashboard/report-cards/page.tsx', 'apps/website/src/app/dashboard/attendance/page.tsx',
    'apps/website/src/app/dashboard/fees/page.tsx', 'apps/website/src/app/dashboard/announcements/page.tsx',
    'apps/website/src/app/dashboard/statistics/page.tsx', 'apps/website/src/app/dashboard/ai-assistant/page.tsx',
]
KEY = {'laptop': 'YouTube 16:9', 'phone': 'TikTok 9:16'}


def _mux(silent: Path, wav: Path, ass: Path, out: Path) -> None:
    cmd = ['ffmpeg', '-y', '-loglevel', 'error', '-i', str(silent), '-i', str(wav), '-vf', f'ass={ass}',
           '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-profile:v', 'high',
           '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-shortest', str(out)]
    p = subprocess.run(cmd, capture_output=True, text=True)
    if p.returncode != 0:
        raise StudioError('ffmpeg could not finish the commercial: ' + p.stderr[-300:], stage='edit')


def _audio_for(plan: dict, starts: dict, narr: dict, work: Path, form: str) -> tuple:
    total, sr = plan['total'], audio.SR
    voice_events = [(starts[sid], audio.resample_to_sr(n['samples'], n['sr']), 1.0) for sid, n in narr.items()]
    sfx = []
    for i, sc in enumerate(plan['scenes']):
        if i:
            sfx.append((max(0.0, sc['start'] - 0.32), audio.sfx_whoosh(), 0.6))
        for ct in sc.get('chipTimes', []):
            sfx.append((sc['start'] + ct, audio.sfx_click(), 0.5))
        if sc['type'] == 'cta':
            sfx.append((sc['start'] + 2.0, audio.sfx_chime(), 0.35))
        if sc['type'] == 'reveal':
            sfx.append((sc['start'] + 0.45, audio.sfx_chime(), 0.3))
    music = audio.music(total + 1.0)[:int(total * sr)]
    fade = np.ones(len(music), np.float32)
    a, b = int(1.5 * sr), int(3.2 * sr)
    fade[:a] = np.linspace(0, 1, a)
    fade[-b:] = np.linspace(1, 0, b)
    music = music * fade
    for name, track in (('voice', audio.place(voice_events, total)), ('sfx', audio.place(sfx, total)), ('music', music)):
        audio.write_wav_f32(work / f'{form}-{name}.wav', track)
    measured = audio.mix_audio(work / f'{form}-voice.wav', work / f'{form}-sfx.wav', work / f'{form}-music.wav', work / f'{form}-mix.wav')
    return work / f'{form}-mix.wav', measured


def run(spec: dict, workdir: str, progress, language: str, formats: list) -> dict:
    cfg = Config()
    script = commercial.get_script(spec.get('topic_slug'))
    out_dir = Path(workdir)
    out_dir.mkdir(parents=True, exist_ok=True)
    work = out_dir / '_scratch'
    metrics = {'stages': {}}
    t_job = time.monotonic()
    lower_priority()
    try:
        progress(1, 'Checking resources')
        require_free_disk(out_dir, cfg.min_free_gb)
        work.mkdir(exist_ok=True)

        # ---- STUDY: read the screens' code, then record the real app. A failure here costs minutes, not an hour.
        t = time.monotonic()
        progress(3, 'Study: reading the screens')
        notes = {'topic': script.SLUG, 'language': language, 'sources_read': len(script.SOURCES)}
        try:
            class _T:  # study.read_sources only needs the list of source files
                sources = script.SOURCES
            notes['sources'] = study.read_sources(cfg, _T)
        except Exception as exc:  # noqa: BLE001 - notes are a bonus, not a gate
            notes['sources_error'] = str(exc)[:200]
        clips: dict = {}
        for k, form in enumerate(('phone', 'laptop')):
            progress(5 + k * 14, f'Study: resetting the demo school ({form})')
            reset_demo(cfg)
            clips.update(asyncio.run(footage.record_clips(cfg, language, form, script.CLIPS, work / 'footage', progress, 6 + k * 14, 18 + k * 14)))
        metrics['stages']['footage'] = round(time.monotonic() - t, 1)
        reset_demo(cfg)

        # ---- VOICE
        t = time.monotonic()
        narrator = voice.Narrator(cfg.voice_for(language), cfg.models_dir)
        narr = {}
        for i, sc in enumerate(script.SCENES):
            narr[sc['id']] = narrator.narrate(sc['vo'][language])
            progress(34 + int(5 * (i + 1) / len(script.SCENES)), f'Voice {i + 1}/{len(script.SCENES)}')
        metrics['stages']['voice'] = round(time.monotonic() - t, 1)

        # ---- STAGE render + AUDIO + captions, one format at a time
        results = {}
        span = 50 // len(formats)
        for k, form in enumerate(formats):
            p0 = 40 + k * span
            plan, starts = commercial.build_plan(language, form, narr, clips, KEY[form], script.SCENES)
            silent = work / f'{form}-silent.mp4'
            t = time.monotonic()
            asyncio.run(render.render_video(cfg, plan, work, silent, progress, p0, p0 + span - 6))
            metrics['stages'][f'render-{form}'] = round(time.monotonic() - t, 1)
            progress(p0 + span - 5, f'Mixing the sound ({KEY[form]})')
            wav, measured = _audio_for(plan, starts, narr, work, form)
            sentences = []
            for sid, n in narr.items():
                off = starts[sid]
                for s in n['sentences']:
                    sentences.append({'words': [(w, off + a, off + b) for w, a, b in s['words']]})
            blocks = captions.build_blocks(sentences)
            vertical = form == 'phone'
            ass = work / f'{form}-captions.ass'
            ass.write_text(captions.to_ass(blocks, width=plan['W'], height=plan['H'], form=form, boxed=False,
                                           margin_v=430 if vertical else 78, size=70 if vertical else 62), encoding='utf-8')
            (out_dir / f'captions-{form}.srt').write_text(captions.to_srt(blocks), encoding='utf-8')
            video = out_dir / f'video-{form}.mp4'
            progress(p0 + span - 3, f'Final encode ({KEY[form]})')
            _mux(silent, wav, ass, video)
            silent.unlink(missing_ok=True)
            results[form] = {'video': video.name, 'duration': plan['total'], 'loudness': measured, 'plan': plan}

        # ---- thumbnail and outputs
        progress(96, 'Thumbnail')
        from ..pipeline import _thumbnail
        main = formats[0]
        feat = next(s for s in results[main]['plan']['scenes'] if s['id'] == script.THUMB)
        thumb = out_dir / 'thumbnail.jpg'
        _thumbnail(cfg, out_dir / results[main]['video'], feat['start'] + 3.6, script.TITLE[language], thumb, work, main)
        (out_dir / f'captions-{main}.srt').rename(out_dir / 'captions.srt')
        for form in formats[1:]:
            (out_dir / f'captions-{form}.srt').unlink(missing_ok=True)
        notes.update({'run_metrics': {**metrics, 'wall_seconds': round(time.monotonic() - t_job, 1)},
                      'scenes': [{k: v for k, v in s.items() if k in ('id', 'type', 'start', 'dur')} for s in results[main]['plan']['scenes']],
                      'voice_over': {sc['id']: sc['vo'][language] for sc in script.SCENES},
                      'loudness': {f: results[f]['loudness'] for f in formats}})
        (out_dir / 'study_notes.json').write_text(json.dumps(notes, ensure_ascii=False, indent=2, default=str), encoding='utf-8')
        files = {'thumbnail': thumb.name, 'captions': 'captions.srt'}
        for form in formats:
            files[form] = results[form]['video']
        progress(100, 'Done')
        return {'files': files, 'duration_seconds': int(round(results[main]['duration'])), 'study_notes': 'study_notes.json'}
    finally:
        wipe(work)
