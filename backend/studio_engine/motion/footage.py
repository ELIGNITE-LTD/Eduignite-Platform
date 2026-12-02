"""FOOTAGE stage: record short, purposeful clips of the real app (the demo school) and keep every distinct frame with its time.

The stage then plays those frames inside the 3D phone and laptop, so what the viewer sees is the real product. Clips are recorded
once per device form (phone and laptop) in the language of the video.
"""
from __future__ import annotations

from pathlib import Path

from ..browser import open_session
from ..config import Config
from ..driver import Driver  # noqa: F401  (documented dependency)
from ..errors import StudioError
from ..recorder import Capture, Timeline


async def record_clips(cfg: Config, language: str, form: str, clips: dict, out_dir: Path, progress=None, p0=0, p1=100) -> dict:
    """clips: id -> (user, ops). Returns {id_suffix: [[t, file uri], ...]} with ids like 'marks_p' (phone) or 'marks_l' (laptop)."""
    suffix = 'p' if form == 'phone' else 'l'
    out_dir.mkdir(parents=True, exist_ok=True)
    result: dict = {}
    tl = Timeline()
    async with open_session(cfg, language=language, form=form, human=True, timeline=tl) as (driver, page, guard):
        frames_dir = out_dir / f'frames-{form}'
        cap = Capture(page, page.context, frames_dir, tl, quality=90)
        await cap.start()
        try:
            n = len(clips)
            logged_in = None
            for i, (cid, (user, ops)) in enumerate(clips.items()):
                if logged_in != user:
                    if logged_in is not None:
                        await driver.run({'op': 'clear_session'})
                    await driver.run({'op': 'login', 'user': user, 'password': '{demo_password}'})
                    logged_in = user
                ops = list(ops)
                # Page loads are not footage: do them first, then start the clip once the page is settled.
                lead = []
                while ops and ops[0]['op'] in ('goto', 'expect', 'goto_verify'):
                    lead.append(ops.pop(0))
                for op in lead:
                    await driver.run(op)
                t0 = tl.now()
                for op in ops:
                    try:
                        await driver.run(op)
                    except Exception as exc:  # noqa: BLE001
                        raise StudioError(f'Footage "{cid}" ({form}) failed at {op["op"]}: {str(exc).splitlines()[0][:200]}', stage='footage') from exc
                    guard.raise_if_violated()
                t1 = tl.now()
                result[f'{cid}_{suffix}'] = (t0, t1)
                if progress:
                    progress(p0 + int((p1 - p0) * (i + 1) / n), f'Recording the app ({form}): {i + 1}/{n}')
        finally:
            await cap.stop()
        guard.raise_if_violated()
    # Split the frame list into clips; times start at 0 at each clip's first frame.
    out = {}
    for key, (t0, t1) in result.items():
        frames = [[round(max(0.0, t - t0), 3), (frames_dir / name).as_uri()] for t, name in cap.frames if t0 - 0.05 <= t <= t1 + 0.05]
        # the picture on screen at the start of the clip may have been captured just before it began
        before = [(t, name) for t, name in cap.frames if t < t0]
        if before and (not frames or frames[0][0] > 0.05):
            frames.insert(0, [0.0, (frames_dir / before[-1][1]).as_uri()])
        if not frames:
            raise StudioError(f'No footage frames for "{key}".', stage='footage')
        out[key] = frames
    return out
