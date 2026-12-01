"""Browser/session plumbing shared by the dry run and the recorder, and the demo reset."""
from __future__ import annotations

import os
import subprocess
from contextlib import asynccontextmanager

from .config import Config
from .driver import Driver
from .errors import StudioError
from .guard import RequestGuard

CHROMIUM_ARGS = [
    '--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars', '--disable-features=Translate',
    '--font-render-hinting=none', '--disable-gpu-vsync', '--autoplay-policy=no-user-gesture-required',
]


def reset_demo(cfg: Config) -> None:
    """Put the demo database back to its seeded state (the engine never touches any other database)."""
    env = dict(os.environ)
    env['ENVIRONMENT'] = 'demo'
    proc = subprocess.run(cfg.reset_cmd, cwd=cfg.reset_cwd, env=env, capture_output=True, text=True, timeout=900)
    if proc.returncode != 0:
        raise StudioError(f'Could not reset the demo data: {proc.stderr.strip()[-300:] or proc.stdout.strip()[-300:]}', stage='reset')


def chromium_kwargs(cfg: Config) -> dict:
    kw = {'args': CHROMIUM_ARGS, 'headless': True}
    if cfg.chromium_path:
        kw['executable_path'] = cfg.chromium_path
    return kw


@asynccontextmanager
async def open_session(cfg: Config, *, language: str, form: str, human: bool, timeline=None, guard: RequestGuard | None = None):
    """Yield (driver, page, guard) for 'laptop' or 'phone'. The guard is installed before any page exists."""
    from playwright.async_api import async_playwright

    guard = guard or RequestGuard(cfg.allowed_hosts)
    touch = form == 'phone'
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(**chromium_kwargs(cfg))
        if touch:
            vw, vh = cfg.phone_viewport
            scale = cfg.phone_scale
        else:
            vw, vh = cfg.laptop_viewport
            scale = cfg.laptop_scale if human else 1
        ctx = await browser.new_context(
            viewport={'width': vw, 'height': vh}, device_scale_factor=scale,
            is_mobile=touch, has_touch=touch,
            locale='fr-FR' if language == 'fr' else 'en-US',
            timezone_id='Africa/Douala', service_workers='block',
            user_agent=('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
                        if touch else None),
        )
        await guard.install(ctx)
        await ctx.add_init_script(f"localStorage.setItem('eduignite_lang','{language}')")
        if human:
            await ctx.add_init_script(Driver.init_script(touch))
        page = await ctx.new_page()
        problems: list = []
        page.on('pageerror', lambda e: problems.append(f'js: {str(e)[:160]}'))
        page.on('response', lambda r: problems.append(f'http {r.status}: {r.url.split("?")[0][-80:]}')
                if r.status >= 500 else None)
        driver = Driver(page, base_url=cfg.demo_frontend_url, language=language, human=human, touch=touch,
                        timeline=timeline, demo_password=cfg.demo_password)
        driver.problems = problems
        try:
            yield driver, page, guard
        finally:
            await browser.close()
        guard.raise_if_violated()
