"""Render the motion stage to a silent video: one Chromium page, frame by frame, piped straight into ffmpeg.

The page (stage.html built from stage.css + stage.js + a JSON plan) is deterministic: ``seek(t)`` positions every element for
time t and resolves once the footage frames shown at that moment have decoded, so the picture never drifts from the audio.
Chromium is blocked from the network; it only reads local files.
"""
from __future__ import annotations

import json
import asyncio
import subprocess
from pathlib import Path

from ..browser import chromium_kwargs
from ..config import Config
from ..errors import StudioError

HERE = Path(__file__).resolve().parent
FPS = 30


def build_html(plan: dict) -> str:
    css, js = (HERE / 'stage.css').read_text(), (HERE / 'stage.js').read_text()
    return ('<!doctype html><html><head><meta charset="utf-8"><style>' + css + '</style></head><body><div id="stage"></div>'
            '<script>window.PLAN=' + json.dumps(plan).replace('</', '<\\/') + ';</script><script>' + js + '</script></body></html>')


async def _open(cfg: Config, plan: dict, work: Path):
    from playwright.async_api import async_playwright
    html = work / f"stage-{plan['W']}x{plan['H']}.html"
    html.write_text(build_html(plan), encoding='utf-8')
    pw = await async_playwright().start()
    browser = await pw.chromium.launch(**chromium_kwargs(cfg))
    ctx = await browser.new_context(viewport={'width': plan['W'], 'height': plan['H']}, device_scale_factor=1)

    async def only_local(route):
        if route.request.url.startswith(('file:', 'data:', 'about:')):
            await route.continue_()
        else:
            await route.abort()
    await ctx.route('**/*', only_local)
    page = await ctx.new_page()
    errors: list = []
    page.on('pageerror', lambda e: errors.append(str(e)[:200]))
    await page.goto(html.as_uri())
    await page.wait_for_function('window.__ready === true', timeout=30000)
    await page.evaluate('document.fonts.ready')
    return pw, browser, page, errors


async def sample_frames(cfg: Config, plan: dict, work: Path, times: list, out_dir: Path) -> list:
    """Development/QA: PNG stills at the given times."""
    out_dir.mkdir(parents=True, exist_ok=True)
    pw, browser, page, errors = await _open(cfg, plan, work)
    files = []
    try:
        for t in times:
            await page.evaluate(f'seek({t})')
            f = out_dir / f'{plan["W"]}x{plan["H"]}-{t:07.3f}.png'
            await page.screenshot(path=str(f))
            files.append(str(f))
    finally:
        await browser.close()
        await pw.stop()
    if errors:
        raise StudioError('Stage script error: ' + errors[0], stage='render')
    return files


async def render_video(cfg: Config, plan: dict, work: Path, out_mp4: Path, progress=None, p0: int = 0, p1: int = 100) -> dict:
    total = plan['total']
    n = int(total * FPS)
    pw, browser, page, errors = await _open(cfg, plan, work)
    cmd = ['ffmpeg', '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', str(FPS), '-vcodec', 'mjpeg', '-i', '-',
           '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(out_mp4)]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    try:
        for i in range(n):
            shot = None
            for attempt in (1, 2):   # a frame that stalls is retried once, then the job fails with a clear message (not hours later)
                try:
                    await asyncio.wait_for(page.evaluate(f'seek({i / FPS})'), 60)
                    shot = await page.screenshot(type='jpeg', quality=94, timeout=60000)
                    break
                except Exception as exc:  # noqa: BLE001 - timeout or a closed page
                    if attempt == 2:
                        raise StudioError(f'The stage stalled at {i / FPS:.1f}s ({type(exc).__name__}).', stage='render') from exc
            proc.stdin.write(shot)
            if progress and i % 45 == 0:
                progress(p0 + int((p1 - p0) * i / n), f'Rendering {plan["name"]}: {i / FPS:.0f}s of {total:.0f}s')
        if errors:
            raise StudioError('Stage script error: ' + errors[0], stage='render')
    finally:
        try:
            proc.stdin.close()
        except Exception:  # noqa: BLE001
            pass
        await browser.close()
        await pw.stop()
    rc = proc.wait()
    if rc != 0:
        raise StudioError('ffmpeg failed while encoding the commercial: ' + proc.stderr.read().decode()[-300:], stage='render')
    return {'frames': n, 'fps': FPS}
