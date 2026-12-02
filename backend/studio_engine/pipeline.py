"""The whole job: STUDY -> SCRIPT -> VOICE -> RECORD -> EDIT -> thumbnail -> clean up."""
from __future__ import annotations

import asyncio
import concurrent.futures
import json
import os
import resource
import shutil
import subprocess
import time
from pathlib import Path
from typing import Callable

import numpy as np

from . import audio, captions, cards, edit, recorder, script, study, voice
from .browser import reset_demo
from .config import Config
from .errors import StudioError
from .locators import pick
from .resources import lower_priority, require_free_disk, wipe
from .topics import load_topic

SUCCESS_STEPS = {'request-submit', 'prov-submit', 'act-fill', 'struct-classes', 'subj-apply', 'staff-save', 'stud-save'}
LABELS = {'en': ('Chapter', 'Thank you for watching', 'Learn more inside the app'),
          'fr': ('Chapitre', 'Merci de votre attention', "Pour en savoir plus, ouvrez l'application")}
FORMS = {'laptop': (1920, 1080), 'phone': (1080, 1920)}


def validate_spec(spec: dict) -> tuple:
    for key in ('job_id', 'kind', 'topic_slug', 'language', 'formats'):
        if key not in spec:
            raise StudioError(f'Missing "{key}" in the job spec.', stage='spec')
    if spec['kind'] not in ('tutorial', 'commercial'):
        raise StudioError(f'Unsupported kind {spec["kind"]!r}; use "tutorial" or "commercial".', stage='spec')
    if spec['language'] not in ('en', 'fr'):
        raise StudioError('language must be "en" or "fr".', stage='spec')
    formats = list(dict.fromkeys(spec['formats']))
    if not formats or any(f not in FORMS for f in formats):
        raise StudioError('formats must be a non-empty list of "laptop" and/or "phone".', stage='spec')
    return spec['language'], formats


def _cpu_seconds() -> float:
    c, s = resource.getrusage(resource.RUSAGE_CHILDREN), resource.getrusage(resource.RUSAGE_SELF)
    return c.ru_utime + c.ru_stime + s.ru_utime + s.ru_stime


def select_chapters(topic, wanted):
    """Return (topic cut after the last wanted chapter, ids of steps that run but stay out of the video).

    ``wanted`` is a list of chapter ids (None or empty = the whole flow). Chapters before the last wanted one that were not
    asked for are still executed, because each chapter builds on the state the previous one left behind.
    """
    if not wanted:
        return topic, set()
    order = [c.id for c in topic.chapters]
    unknown = [w for w in wanted if w not in order]
    if unknown:
        raise StudioError(f'Unknown chapter(s) in the brief: {", ".join(unknown)}.', stage='study')
    last = max(order.index(w) for w in wanted)
    keep = set(order[:last + 1])
    from dataclasses import replace
    run = replace(topic, steps=[s for s in topic.steps if s.chapter in keep])
    hidden = {s.id for s in run.steps if s.chapter not in wanted}
    return run, hidden


def _chapter_index(topic, chapters_with_steps: list) -> dict:
    return {cid: i for i, cid in enumerate(chapters_with_steps)}


def _edit_form(cfg: Config, topic, language, form, rec, narr, scr, card_files, work: Path, out_dir: Path, progress, p0, p1) -> dict:
    W, H = FORMS[form]
    chapters = [c for c in topic.chapters if topic.steps_of(c.id)]
    cidx = _chapter_index(topic, [c.id for c in chapters])
    progress(p0, f'Editing {form}: screen video')
    screen = work / f'{form}-screen.mp4'
    if form == 'phone':
        sw, sh = cards.PHONE_SCREEN
        tmap = edit.build_screen(rec, work, screen, out_w=sw, out_h=sh, max_zoom=1.25, width_share=0.8)
        content = work / 'phone-content.mp4'
        edit.compose_phone(screen, card_files['canvas'], card_files['frame'], content, cards.PHONE_POS, tmap.total)
        screen.unlink(missing_ok=True)
    else:
        content = screen
        tmap = edit.build_screen(rec, work, content, out_w=W, out_h=H, max_zoom=1.35, width_share=0.42)

    first_out = {}
    for st in rec['steps']:
        first_out.setdefault(st['chapter'], tmap.rec_to_out(st['start']))
    starts = [first_out[c.id] for c in chapters]
    plan = edit.plan_timeline(starts, tmap.total, len(chapters))
    content_clip = {c['index']: c for c in plan['clips'] if c['kind'] == 'content'}

    def to_final(rec_t: float):
        u = tmap.rec_to_out(rec_t)
        i = max(0, min(len(chapters) - 1, np.searchsorted(plan['bounds'][1:-1], u, side='right')))
        c = content_clip[int(i)]
        return c['start'] + (u - c['src_start'])

    progress(p0 + (p1 - p0) // 3, f'Editing {form}: audio')
    total = plan['total']
    sr = audio.SR
    voice_events, sentences_abs = [], []
    for st in rec['steps']:
        nar = narr[st['id']]
        t0 = to_final(st['nar_start'])
        voice_events.append((t0, audio.resample_to_sr(nar['samples'], nar['sr']), 1.0))
        sentences_abs.append(None)
        sentences_abs[-1] = [{'words': [(w, t0 + s, t0 + e) for w, s, e in sent['words']]} for sent in nar['sentences']]
    voice_track = audio.place(voice_events, total)
    sfx_events = [(to_final(t), audio.sfx_click(), 0.8) for t in rec['clicks'] if t <= rec['duration']]
    for c in plan['clips'][1:]:
        sfx_events.append((max(0.0, c['start'] - 0.15), audio.sfx_whoosh(), 0.55))
    for st in rec['steps']:
        if st['id'] in SUCCESS_STEPS:
            sfx_events.append((max(0.0, to_final(st['end']) - 1.1), audio.sfx_chime(), 0.3))
    sfx_track = audio.place(sfx_events, total)
    music_track = audio.music(total + 1.0)[:int(total * sr)]
    n = len(music_track)
    fade = np.ones(n, np.float32)
    a, b = int(2 * sr), int(3.5 * sr)
    fade[:a] = np.linspace(0, 1, a)
    fade[-b:] = np.linspace(1, 0, b)
    music_track = music_track * fade
    for name, track in (('voice', voice_track), ('sfx', sfx_track), ('music', music_track)):
        audio.write_wav_f32(work / f'{form}-{name}.wav', track)
    measured = audio.mix_audio(work / f'{form}-voice.wav', work / f'{form}-sfx.wav', work / f'{form}-music.wav', work / f'{form}-mix.wav')

    progress(p0 + (p1 - p0) * 2 // 3, f'Editing {form}: captions and final encode')
    blocks = captions.build_blocks([s for per_step in sentences_abs for s in per_step])
    lower = []
    for i, c in enumerate(chapters if topic.style != 'commercial' else []):
        s0 = content_clip[i]['start'] + 0.9
        lower.append((s0, s0 + 5.0, i + 1, pick(c.title, language)))
    ass = work / f'{form}-captions.ass'
    ass.write_text(captions.to_ass(blocks, width=W, height=H, form=form, lower_thirds=lower), encoding='utf-8')
    srt = out_dir / f'captions-{form}.srt'
    srt.write_text(captions.to_srt(blocks), encoding='utf-8')
    video = out_dir / f'video-{form}.mp4'
    edit.compose_final(plan, card_files, content, ass, work / f'{form}-mix.wav', video, (W, H))
    return {'video': video.name, 'srt': srt.name, 'duration': total, 'loudness': measured, 'plan': plan,
            'chapter_starts_final': [content_clip[i]['start'] for i in range(len(chapters))]}


def _thumbnail(cfg: Config, video: Path, at: float, title: str, out: Path, work: Path, form: str) -> None:
    import base64
    frame = work / 'thumb-frame.jpg'
    edit.run_ffmpeg(['-ss', f'{at:.2f}', '-i', str(video), '-frames:v', '1', '-q:v', '3', str(frame)])
    uri = 'data:image/jpeg;base64,' + base64.b64encode(frame.read_bytes()).decode()
    w, h = (1280, 720) if form == 'laptop' else (720, 1280)
    html = f"""<!doctype html><html><body style="margin:0;width:{w}px;height:{h}px;position:relative;font-family:'Inter',sans-serif;overflow:hidden">
<img src="{uri}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:brightness(.97)">
<div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(16,36,58,0) 35%,rgba(16,36,58,.94) 85%)"></div>
<div style="position:absolute;left:{w*.06:.0f}px;right:{w*.06:.0f}px;bottom:{h*.09:.0f}px;color:#fff">
<div style="font-weight:800;font-size:{h*.055:.0f}px;letter-spacing:-.03em">Edu<span style="color:#67d0e4">Ignite</span></div>
<div style="width:{h*.09:.0f}px;height:6px;background:#67d0e4;border-radius:4px;margin:{h*.02:.0f}px 0"></div>
<div style="font-weight:700;font-size:{h*.062:.0f}px;line-height:1.15">{title}</div></div></body></html>"""

    async def go():
        from playwright.async_api import async_playwright
        from .browser import chromium_kwargs
        async with async_playwright() as pw:
            b = await pw.chromium.launch(**chromium_kwargs(cfg))
            p = await b.new_page(viewport={'width': w, 'height': h})
            await p.set_content(html)
            await p.screenshot(path=str(out), type='jpeg', quality=88)
            await b.close()
    asyncio.run(go())


def thread_safe_progress(progress: Callable[[int, str], None]) -> Callable[[int, str], None]:
    """The Studio app reports progress by updating the database with Django's synchronous ORM, which refuses to run
    inside a running asyncio event loop (the browser recording runs in one). Inside a loop the callback therefore runs on
    its own short-lived thread (with its own database connection, closed afterwards); outside a loop it runs directly."""

    def run_and_close(pct: int, message: str) -> None:
        try:
            progress(pct, message)
        finally:
            try:
                from django.db import connections

                connections.close_all()
            except Exception:  # noqa: BLE001 - the engine also works without Django
                pass

    def call(pct: int, message: str) -> None:
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            progress(pct, message)
            return
        with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
            pool.submit(run_and_close, pct, message).result()

    return call


def run_job(spec: dict, workdir: str, progress: Callable[[int, str], None]) -> dict:
    progress = thread_safe_progress(progress)
    language, formats = validate_spec(spec)
    if spec['kind'] == 'commercial':
        from .motion.pipeline import run as run_motion
        return run_motion(spec, workdir, progress, language, formats)
    cfg = Config()
    out_dir = Path(workdir)
    out_dir.mkdir(parents=True, exist_ok=True)
    work = out_dir / '_scratch'
    metrics = {'stages': {}}
    t_job, cpu0 = time.monotonic(), _cpu_seconds()
    lower_priority()
    try:
        progress(1, 'Checking resources')
        require_free_disk(out_dir, cfg.min_free_gb)
        work.mkdir(exist_ok=True)
        topic = load_topic(spec['topic_slug'])
        limit = int(os.environ.get('STUDIO_DEBUG_STEPS', '0'))   # development only: record just the first N steps
        if limit:
            from dataclasses import replace
            topic = replace(topic, steps=topic.steps[:limit])

        # ---------------------------------------------------------------- STUDY
        t = time.monotonic()
        progress(3, 'Study: reading the code')
        # A brief may ask for only some chapters. Later chapters are never run; earlier ones the flow depends on still run,
        # but hidden (their time is cut from the video and they are not narrated).
        topic_run, hidden_ids = select_chapters(topic, spec.get('chapters'))
        full_topic, topic = topic, topic_run
        sources = study.read_sources(cfg, topic)
        progress(6, 'Study: resetting demo data')
        reset_demo(cfg)
        dry = None
        for form in formats:                      # every requested format must complete the whole flow before anything is recorded
            if dry is not None:
                reset_demo(cfg)
            res_dry = asyncio.run(study.dry_run(cfg, topic, language, out_dir, progress, form))
            dry = dry or res_dry
        notes = study.build_notes(topic, language, sources, dry)
        topic_run = topic
        if hidden_ids:
            from dataclasses import replace as _replace
            topic = _replace(topic, steps=[s for s in topic.steps if s.id not in hidden_ids])
        notes['dry_run_formats'] = list(formats)
        metrics['stages']['study'] = round(time.monotonic() - t, 1)

        # ---------------------------------------------------------------- SCRIPT
        progress(25, 'Writing the script')
        scr = script.build_script(topic, notes, language)
        by_id = {s['id']: s['text'] for c in scr['chapters'] for s in c['steps']}
        notes['script'] = scr

        # ---------------------------------------------------------------- VOICE
        t = time.monotonic()
        narrator = voice.Narrator(cfg.voice_for(language), cfg.models_dir)
        narr = {}
        for i, st in enumerate(topic.steps):
            narr[st.id] = narrator.narrate(by_id[st.id])
            progress(27 + int(13 * (i + 1) / len(topic.steps)), f'Voice {i + 1}/{len(topic.steps)}')
        spoken = sum(n['duration'] for n in narr.values())
        if spoken > cfg.max_minutes * 60:
            raise StudioError(f'Narration is {spoken / 60:.1f} minutes, over the {cfg.max_minutes} minute maximum.', stage='voice')
        notes['voice'] = {'name': cfg.voice_for(language), 'spoken_seconds': round(spoken, 1)}
        metrics['stages']['voice'] = round(time.monotonic() - t, 1)

        # ---------------------------------------------------------------- RECORD
        t = time.monotonic()
        recs = {}
        span = 36 // len(formats)
        for k, form in enumerate(formats):
            p0 = 41 + k * span
            recs[form] = asyncio.run(recorder.record_form(cfg, topic_run, language, form, narr, work, progress, p0, p0 + span, hidden_ids))
        metrics['stages']['record'] = round(time.monotonic() - t, 1)
        reset_demo(cfg)   # leave the demo clean

        # ---------------------------------------------------------------- EDIT
        t = time.monotonic()
        lbl, thanks, thanks_sub = LABELS[language]
        commercial = topic.style == 'commercial'
        if commercial:
            lbl = 'Le problème' if language == 'fr' else 'The problem'
            thanks, thanks_sub = topic.cta.get(language, (thanks, thanks_sub))
        chapters = [c for c in topic.chapters if topic.steps_of(c.id)]
        card_files = asyncio.run(cards.render_all(
            cfg, work / 'cards', title=pick(topic.title, language), tag=('EduIgnite' if commercial else 'Tutoriel' if language == 'fr' else 'Tutorial'),
            chapters=[(pick(c.title, language), pick(c.summary, language)) for c in chapters], label=lbl,
            thanks=thanks, thanks_sub=thanks_sub, forms=formats, commercial=commercial))
        results, p = {}, 79
        for form in formats:
            results[form] = _edit_form(cfg, topic, language, form, recs[form], narr, None, card_files[form], work, out_dir,
                                       progress, p, p + 8)
            p += 9
            shutil.rmtree(recs[form]['frames_dir'], ignore_errors=True)
        metrics['stages']['edit'] = round(time.monotonic() - t, 1)

        # ---------------------------------------------------------------- thumbnail, outputs
        progress(97, 'Thumbnail')
        main = formats[0]
        res = results[main]
        thumb = out_dir / 'thumbnail.jpg'
        mid = res['chapter_starts_final'][min(3, len(res['chapter_starts_final']) - 1)] + 8
        _thumbnail(cfg, out_dir / res['video'], min(mid, res['duration'] - 6), pick(topic.title, language), thumb, work, main)
        captions_name = 'captions.srt'
        (out_dir / res['srt']).rename(out_dir / captions_name)
        for form in formats[1:]:
            (out_dir / results[form]['srt']).unlink(missing_ok=True)

        metrics.update({
            'wall_seconds': round(time.monotonic() - t_job, 1), 'cpu_seconds': round(_cpu_seconds() - cpu0, 1),
            'peak_rss_mb_self': round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024),
            'peak_rss_mb_largest_child': round(resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss / 1024),
        })
        notes['run_metrics'] = metrics
        notes['loudness'] = {f: results[f]['loudness'] for f in formats}
        study.write_notes(notes, out_dir)

        files = {'thumbnail': thumb.name, 'captions': captions_name}
        for form in ('laptop', 'phone'):
            if form in results:
                files[form] = results[form]['video']
        progress(100, 'Done')
        return {'files': files, 'duration_seconds': int(round(results[main]['duration'])), 'study_notes': 'study_notes.json'}
    finally:
        wipe(work)
        wipe(out_dir / 'study')
