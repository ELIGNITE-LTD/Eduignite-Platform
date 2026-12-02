"""RECORD stage: drive the validated flow at the pace of the narration and capture it.

Frames are grabbed from the page compositor (CDP) at full device resolution and stored as JPEG with their
timestamps; identical consecutive frames are not stored again. The editor turns them into video.
"""
from __future__ import annotations

import asyncio
import base64
import hashlib
import time
from pathlib import Path

from .browser import open_session, reset_demo
from .config import Config
from .errors import GuardViolation, RecordFailed
from .locators import pick

DEAD_PREFIX = {'clear_session', 'goto', 'expect'}
UI_OPS = {'click', 'type', 'choose', 'check', 'check_all', 'set_number', 'scroll_to', 'login'}
LEAD_IN = 0.25
TAIL = 0.55


class Timeline:
    def __init__(self):
        self.t0 = time.monotonic()
        self.focus_events: list = []
        self.dead_intervals: list = []
        self.clicks: list = []
        self.steps: list = []

    def now(self) -> float:
        return time.monotonic() - self.t0

    def focus(self, box: dict):
        self.focus_events.append({'t': round(self.now(), 3), 'x': box['x'], 'y': box['y'], 'w': box['width'], 'h': box['height']})

    def dead(self, t0, t1):
        if t0 is not None and t1 - t0 > 0.5:
            self.dead_intervals.append((round(t0, 3), round(t1, 3)))

    def click(self):
        self.clicks.append(round(self.now(), 3))


class Capture:
    """Background frame grabber."""

    def __init__(self, page, ctx, frames_dir: Path, timeline: Timeline, quality: int = 82):
        self.page, self.ctx, self.dir, self.tl, self.quality = page, ctx, frames_dir, timeline, quality
        self.frames: list = []          # (t, filename)
        self._stop = False
        self._task = None
        self._last = None

    async def start(self):
        self.dir.mkdir(parents=True, exist_ok=True)
        self.cdp = await self.ctx.new_cdp_session(self.page)
        self._task = asyncio.create_task(self._loop())

    async def _loop(self):
        n = 0
        while not self._stop:
            try:
                r = await asyncio.wait_for(
                    self.cdp.send('Page.captureScreenshot', {'format': 'jpeg', 'quality': self.quality, 'optimizeForSpeed': True}), 4)
            except Exception:
                await asyncio.sleep(0.05)
                continue
            t = self.tl.now()
            data = base64.b64decode(r['data'])
            digest = hashlib.blake2b(data, digest_size=12).digest()
            if digest != self._last:
                name = f'{n:06d}.jpg'
                (self.dir / name).write_bytes(data)
                self.frames.append((round(t, 3), name))
                self._last = digest
                n += 1
            elif not self.frames:
                pass
            await asyncio.sleep(0)

    async def stop(self):
        self._stop = True
        if self._task:
            try:
                await asyncio.wait_for(self._task, 8)
            except Exception:
                self._task.cancel()


async def record_form(cfg: Config, topic, language: str, form: str, narration: dict, out_dir: Path, progress, p0: int, p1: int,
                      hidden=frozenset()) -> dict:
    """Record one format ('laptop' or 'phone'). `narration` maps step id -> Narrator.narrate() result."""
    reset_demo(cfg)
    tl = Timeline()
    frames_dir = out_dir / f'frames-{form}'
    async with open_session(cfg, language=language, form=form, human=True, timeline=tl) as (driver, page, guard):
        orig_click = driver._click_at

        async def click_and_log(x, y):
            tl.click()
            await orig_click(x, y)
        driver._click_at = click_and_log

        cap = Capture(page, page.context, frames_dir, tl)
        await cap.start()
        try:
            await asyncio.sleep(0.6)
            n = len(topic.steps)
            for i, step in enumerate(topic.steps):
                if step.id in hidden:
                    # Needed to reach the state the next chapter starts from, but not part of this video: run it and cut its time.
                    t_hidden = tl.now()
                    for op in step.ops:
                        try:
                            await driver.run(op)
                        except GuardViolation:
                            raise
                        except Exception as exc:
                            raise RecordFailed(f'Recording failed at step "{step.id}" ({form}): {str(exc).splitlines()[0][:240]}') from exc
                        guard.raise_if_violated()
                    tl.dead(t_hidden, tl.now())
                    progress(p0 + int((p1 - p0) * (i + 1) / n), f'Recording {form}: step {i + 1}/{n}')
                    continue
                nar = narration[step.id]
                rec = {'id': step.id, 'chapter': step.chapter, 'start': tl.now()}
                ops = list(step.ops)
                k = 0
                while k < len(ops) and ops[k]['op'] in DEAD_PREFIX:
                    await driver.run(ops[k])
                    guard.raise_if_violated()
                    k += 1
                nar_start = tl.now() + LEAD_IN
                rec['nar_start'] = nar_start
                rec['sentences'] = [(s['start'], s['end']) for s in nar['sentences']]
                rec['duration'] = nar['duration']
                await asyncio.sleep(LEAD_IN)
                rest = ops[k:]
                ui_idx = [j for j, o in enumerate(rest) if o['op'] in UI_OPS]
                n_sent = max(1, len(nar['sentences']))
                group_of = {j: min(n_sent - 1, pos * n_sent // max(1, len(ui_idx))) for pos, j in enumerate(ui_idx)}
                started = set()
                for j, op in enumerate(rest):
                    g = group_of.get(j)
                    if g is not None and g not in started:
                        started.add(g)
                        due = nar_start + nar['sentences'][g]['start'] - 0.05
                        wait = due - tl.now()
                        if wait > 0:
                            await asyncio.sleep(wait)
                    try:
                        await driver.run(op)
                    except GuardViolation:
                        raise
                    except Exception as exc:
                        raise RecordFailed(f'Recording failed at step "{step.id}" ({form}): {str(exc).splitlines()[0][:240]}') from exc
                    guard.raise_if_violated()
                end_due = nar_start + nar['duration'] + TAIL
                if end_due > tl.now():
                    await asyncio.sleep(end_due - tl.now())
                rec['end'] = tl.now()
                tl.steps.append(rec)
                progress(p0 + int((p1 - p0) * (i + 1) / n), f'Recording {form}: step {i + 1}/{n}')
            await asyncio.sleep(0.8)
        finally:
            await cap.stop()
        guard.raise_if_violated()
    return {
        'form': form, 'frames_dir': str(frames_dir), 'frames': cap.frames, 'duration': tl.now(),
        'steps': tl.steps, 'focus': tl.focus_events, 'dead': tl.dead_intervals, 'clicks': tl.clicks,
        'viewport': list(cfg.phone_viewport if form == 'phone' else cfg.laptop_viewport),
        'scale': cfg.phone_scale if form == 'phone' else cfg.laptop_scale,
        'problems': list(getattr(driver, 'problems', []))[:20],
    }
