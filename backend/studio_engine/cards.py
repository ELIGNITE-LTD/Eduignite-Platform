"""Title/chapter/outro cards and the phone frame, rendered to PNG by Chromium (open fonts only: Inter)."""
from __future__ import annotations

import html
from pathlib import Path

from .browser import chromium_kwargs
from .config import Config

NAVY, BLUE, CYAN, WHITE = '#10243a', '#26507a', '#67d0e4', '#ffffff'
FONT = "'Inter','Noto Sans',sans-serif"

PHONE_SCREEN = (740, 1600)            # visible screen window inside the 1080x1920 phone canvas
PHONE_POS = (170, 70)
BEZEL = 26


def _page(w: int, h: int, body: str, extra_css: str = '') -> str:
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>
*{{box-sizing:border-box;margin:0}}
html,body{{width:{w}px;height:{h}px;overflow:hidden;font-family:{FONT};color:{WHITE}}}
.bg{{position:absolute;inset:0;background:radial-gradient(120% 90% at 15% 10%,{BLUE} 0%,{NAVY} 62%);}}
.bg:after{{content:'';position:absolute;inset:0;background:repeating-linear-gradient(135deg,rgba(255,255,255,.025) 0 2px,transparent 2px 46px)}}
.wrap{{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;padding:0 {int(w*.09)}px}}
.brand{{font-weight:800;letter-spacing:-.03em;font-size:{int(min(w,h)*.085)}px}}
.brand b{{color:{CYAN};font-weight:800}}
.bar{{width:{int(min(w,h)*.12)}px;height:{max(6,int(min(w,h)*.008))}px;background:{CYAN};border-radius:6px;margin:{int(min(w,h)*.03)}px 0}}
.title{{font-weight:700;font-size:{int(min(w,h)*.052)}px;line-height:1.18;max-width:{int(w*.82)}px;letter-spacing:-.01em}}
.sub{{margin-top:{int(min(w,h)*.025)}px;font-size:{int(min(w,h)*.028)}px;color:rgba(255,255,255,.72);max-width:{int(w*.78)}px;line-height:1.4}}
.num{{font-weight:800;font-size:{int(min(w,h)*.2)}px;line-height:1;color:{CYAN};letter-spacing:-.04em}}
.tag{{font-size:{int(min(w,h)*.022)}px;letter-spacing:.32em;text-transform:uppercase;color:rgba(255,255,255,.6);font-weight:600;margin-bottom:{int(min(w,h)*.02)}px}}
{extra_css}
</style></head><body><div class="bg"></div>{body}</body></html>"""


def intro_html(w, h, title, tag):
    return _page(w, h, f'<div class="wrap"><div class="tag">{html.escape(tag)}</div><div class="brand">Edu<b>Ignite</b></div>'
                       f'<div class="bar"></div><div class="title">{html.escape(title)}</div></div>')


def chapter_html(w, h, number, total, title, summary, label):
    return _page(w, h, f'<div class="wrap"><div class="tag">{html.escape(label)} {number} / {total}</div><div class="num">{number:02d}</div>'
                       f'<div class="bar"></div><div class="title">{html.escape(title)}</div><div class="sub">{html.escape(summary)}</div></div>')


def beat_html(w, h, label, problem, solution):
    """Commercial card: the problem in large type, the answer under it."""
    return _page(w, h, f'<div class="wrap"><div class="tag">{html.escape(label)}</div>'
                       f'<div class="title" style="font-size:{int(min(w,h)*.075)}px;line-height:1.1">{html.escape(problem)}</div>'
                       f'<div class="bar"></div><div class="title" style="color:{CYAN};font-size:{int(min(w,h)*.05)}px">{html.escape(solution)}</div></div>')


def outro_html(w, h, thanks, sub):
    return _page(w, h, f'<div class="wrap" style="align-items:center;text-align:center"><div class="brand">Edu<b>Ignite</b></div>'
                       f'<div class="bar"></div><div class="title" style="text-align:center">{html.escape(thanks)}</div>'
                       f'<div class="sub" style="text-align:center">{html.escape(sub)}</div></div>')


def phone_canvas_html():
    return _page(1080, 1920, '', '.bg{background:radial-gradient(110% 70% at 50% 0%,#2f6aa0 0%,#10243a 70%)}')


def phone_frame_html():
    sw, sh = PHONE_SCREEN
    x, y = PHONE_POS
    return f"""<!doctype html><html><head><style>
html,body{{margin:0;width:1080px;height:1920px;background:transparent;overflow:hidden}}
.hole{{position:absolute;left:{x}px;top:{y}px;width:{sw}px;height:{sh}px;border-radius:58px;
box-shadow:0 0 0 {BEZEL}px #0a0f14,0 0 0 {BEZEL+3}px #3a4756,0 30px 70px 20px rgba(0,0,0,.45)}}
.notch{{position:absolute;left:{x+sw//2-80}px;top:{y+16}px;width:160px;height:36px;border-radius:20px;background:#0a0f14}}
</style></head><body><div class="hole"></div><div class="notch"></div></body></html>"""


async def render_all(cfg: Config, out_dir: Path, *, title: str, tag: str, chapters: list, label: str,
                     thanks: str, thanks_sub: str, forms: list, commercial: bool = False) -> dict:
    """chapters: [(title, summary)] -> {form: {'intro','chapters':[..],'outro', ('canvas','frame' for phone)}} paths."""
    from playwright.async_api import async_playwright
    out_dir.mkdir(parents=True, exist_ok=True)
    result = {}
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(**chromium_kwargs(cfg))
        for form in forms:
            w, h = (1080, 1920) if form == 'phone' else (1920, 1080)
            page = await browser.new_page(viewport={'width': w, 'height': h})
            files = {'chapters': []}

            async def shot(name, markup, transparent=False):
                await page.set_content(markup)
                await page.evaluate('document.fonts.ready')
                path = out_dir / f'{form}-{name}.png'
                await page.screenshot(path=str(path), omit_background=transparent)
                return str(path)

            files['intro'] = await shot('intro', intro_html(w, h, title, tag))
            for i, (ct, cs) in enumerate(chapters, 1):
                markup = beat_html(w, h, label, ct, cs) if commercial else chapter_html(w, h, i, len(chapters), ct, cs, label)
                files['chapters'].append(await shot(f'chapter{i}', markup))
            files['outro'] = await shot('outro', outro_html(w, h, thanks, thanks_sub))
            if form == 'phone':
                files['canvas'] = await shot('canvas', phone_canvas_html())
                files['frame'] = await shot('frame', phone_frame_html(), transparent=True)
            await page.close()
            result[form] = files
        await browser.close()
    return result
