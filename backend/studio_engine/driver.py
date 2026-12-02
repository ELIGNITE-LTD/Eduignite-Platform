"""Executes topic operations in a real browser page.

Two modes with the same code path:
  * fast  (study dry run): no pauses, no cursor, short timeouts; proves every step works.
  * human (recording): eased cursor movement with a visible highlighted cursor and click ripples,
    realistic typing speed, smooth scrolling, and a timeline that receives focus/dead-time events.
"""
from __future__ import annotations

import asyncio
import math
import random
import re

from .errors import StudioError
from .locators import fill_vars, locate, pick, pattern

CURSOR_JS = r"""
(() => {
  if (window.__studioCursor) return;
  window.__studioCursor = true;
  const touch = %TOUCH%;
  const root = document.documentElement;
  const cur = document.createElement('div');
  cur.id = '__studio_cursor';
  cur.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;will-change:transform;opacity:0;transition:opacity .2s';
  const halo = touch
    ? '<div style="position:absolute;left:-26px;top:-26px;width:52px;height:52px;border-radius:50%;background:rgba(255,200,40,.45);border:3px solid rgba(255,255,255,.9);box-shadow:0 2px 10px rgba(0,0,0,.35)"></div>'
    : '<div style="position:absolute;left:-22px;top:-22px;width:44px;height:44px;border-radius:50%;background:rgba(255,205,50,.32)"></div>' +
      '<svg width="30" height="30" viewBox="0 0 24 24" style="position:absolute;left:-3px;top:-2px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))">' +
      '<path d="M4 2 L4 19 L8.6 15 L11.6 22 L14.6 20.7 L11.7 13.9 L18 13.9 Z" fill="#fff" stroke="#10243a" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  cur.innerHTML = halo;
  root.appendChild(cur);
  const place = (x, y) => { cur.style.transform = `translate(${x}px,${y}px)`; cur.style.opacity = 1; };
  window.__studioPlace = place;
  addEventListener('mousemove', e => place(e.clientX, e.clientY), true);
  const ripple = (x, y) => {
    const r = document.createElement('div');
    r.style.cssText = `position:fixed;left:${x - 8}px;top:${y - 8}px;width:16px;height:16px;border-radius:50%;` +
      'border:3px solid rgba(38,80,122,.85);background:rgba(103,208,228,.35);z-index:2147483646;pointer-events:none;' +
      'transition:transform .55s ease-out,opacity .55s ease-out';
    root.appendChild(r);
    requestAnimationFrame(() => { r.style.transform = 'scale(4.2)'; r.style.opacity = 0; });
    setTimeout(() => r.remove(), 650);
  };
  window.__studioRipple = ripple;
  addEventListener('mousedown', e => ripple(e.clientX, e.clientY), true);
  addEventListener('touchstart', e => { const t = e.touches[0]; if (t) { place(t.clientX, t.clientY); ripple(t.clientX, t.clientY); } }, true);
  // Hide Next.js dev overlays / cookie toasts that are not part of the tutorial.
  const st = document.createElement('style');
  st.textContent = 'nextjs-portal{display:none!important}';
  document.head ? document.head.appendChild(st) : root.appendChild(st);
})();
"""


def ease(t: float) -> float:
    return t * t * t * (t * (t * 6 - 15) + 10)  # smootherstep


class Driver:
    def __init__(self, page, *, base_url: str, language: str, human: bool, touch: bool = False,
                 timeline=None, demo_password: str = '', rng_seed: int = 7):
        self.page = page
        self._console = []
        try:
            page.on('pageerror', lambda e: self._console.append(f'pageerror {str(e)[:120]}'))
            page.on('console', lambda m: self._console.append(f'{m.type} {m.text[:120]}') if m.type == 'error' else None)
        except Exception:  # noqa: BLE001 - diagnostics only
            pass
        try:   # remember the QR verification link the app receives with a report card (used by goto_verify)
            page.on('response', lambda r: asyncio.ensure_future(self._note_verify(r)))
        except Exception:  # noqa: BLE001 - diagnostics only
            pass
        self.base = base_url.rstrip('/')
        self.lang = language
        self.human = human
        self.touch = touch
        self.tl = timeline
        self.vars = {'demo_password': demo_password}
        self.pos = (200.0, 200.0)
        self.rng = random.Random(rng_seed)
        self.timeout = 25000 if human else 20000
        self.observed: list = []   # study: what each op saw

    # ------------------------------------------------------------------ helpers
    async def _note_verify(self, response):
        try:
            if 'json' not in (response.headers.get('content-type') or ''):
                return
            text = await response.text()
            m = re.search(r'"verify_url"\s*:\s*"([^"]+/verify/report-card/[^"]+)"', text)
            if m:
                from urllib.parse import urlsplit
                u = urlsplit(m.group(1).replace('\\u0026', '&'))
                self.vars['verify_path'] = u.path + ('?' + u.query if u.query else '')
        except Exception:  # noqa: BLE001 - the page may have closed
            pass

    @staticmethod
    def init_script(touch: bool) -> str:
        return CURSOR_JS.replace('%TOUCH%', 'true' if touch else 'false')

    async def _pause(self, seconds: float):
        if self.human and seconds > 0:
            await asyncio.sleep(seconds)

    def _resolve(self, spec):
        return locate(self.page, fill_vars(pick(spec, self.lang), self.vars))

    async def _look(self) -> str:
        """A short description of what the page shows right now, to put in the error (demo data only)."""
        try:
            info = await self.page.evaluate("""() => ({
              url: location.pathname,
              lang: document.documentElement.lang,
              heading: (document.querySelector('h1,h2') || {}).innerText || '',
              options: [...document.querySelectorAll('[role=option]')].slice(0, 12).map(o => o.innerText.trim()),
              combos: document.querySelectorAll('[role=combobox]').length,
              cb0: (() => { const c = document.querySelector('[role=combobox]'); if (!c) return 'none';
                const r = c.getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
                return [c.getAttribute('aria-expanded'), c.getAttribute('data-state'), c.disabled, Math.round(r.x) + ',' + Math.round(r.y) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height),
                  'on top: ' + (e ? e.tagName + '.' + String(e.className).slice(0, 50) : 'nothing'), innerWidth + 'x' + innerHeight].join(' | '); })(),
              text: document.body.innerText.replace(/\\s+/g, ' ').slice(0, 160)
            })""")
            return f" | page {info['url']} lang={info['lang']!r} heading={info['heading'][:60]!r} combos={info['combos']} cb0=[{info['cb0']}] options={info['options']} text={info['text']!r}"
        except Exception:  # noqa: BLE001
            return ''

    async def _visible(self, loc, what: str):
        try:
            await loc.wait_for(state='visible', timeout=self.timeout)
        except Exception as exc:
            raise StudioError(f'element not found or not visible: {what}' + await self._look()) from exc

    COMFORT_JS = """e => {
      const r = e.getBoundingClientRect();
      let ok = r.top > 60 && r.bottom < innerHeight - 60;
      for (let p = e.parentElement; p && ok; p = p.parentElement) {
        const o = getComputedStyle(p).overflowY;
        if (o === 'auto' || o === 'scroll') {
          const pr = p.getBoundingClientRect();
          if (r.top < pr.top + 24 || r.bottom > pr.bottom - 24) ok = false;
        }
      }
      return ok;
    }"""

    async def _bring_into_view(self, loc):
        if not await loc.evaluate(self.COMFORT_JS):
            if self.human:
                await loc.evaluate("e => e.scrollIntoView({behavior:'smooth',block:'center'})")
                await asyncio.sleep(0.9)
            else:
                await loc.evaluate("e => e.scrollIntoView({block:'center'})")
        return await loc.bounding_box()

    async def _glide(self, x: float, y: float):
        """Eased cursor movement along a slightly curved path."""
        x0, y0 = self.pos
        if not self.human:
            await self.page.mouse.move(x, y)
            self.pos = (x, y)
            return
        dist = math.hypot(x - x0, y - y0)
        duration = min(1.0, 0.35 + dist / 1800)
        steps = max(8, int(duration * 60))
        bend = self.rng.uniform(-0.12, 0.12) * dist
        nx, ny = (-(y - y0), x - x0)
        norm = math.hypot(nx, ny) or 1
        cx, cy = (x0 + x) / 2 + nx / norm * bend, (y0 + y) / 2 + ny / norm * bend
        start = asyncio.get_event_loop().time()
        for i in range(1, steps + 1):
            p = ease(i / steps)
            px = (1 - p) ** 2 * x0 + 2 * (1 - p) * p * cx + p * p * x
            py = (1 - p) ** 2 * y0 + 2 * (1 - p) * p * cy + p * p * y
            await self.page.mouse.move(px, py)
            target = start + duration * i / steps
            delay = target - asyncio.get_event_loop().time()
            if delay > 0:
                await asyncio.sleep(delay)
        self.pos = (x, y)

    async def _target(self, loc, what: str, *, focus=True):
        await self._visible(loc, what)
        box = await self._bring_into_view(loc)
        if not box:
            raise StudioError(f'element has no box: {what}')
        self._last = (loc, box)
        if focus and self.tl:
            self.tl.focus(box)
        x = box['x'] + box['width'] * self.rng.uniform(0.4, 0.6)
        y = box['y'] + box['height'] * self.rng.uniform(0.4, 0.6)
        if self.touch and self.human:
            await self.page.evaluate('([x,y]) => window.__studioPlace && window.__studioPlace(x,y)', [x, y])
            await asyncio.sleep(0.45)
            self.pos = (x, y)
        else:
            await self._glide(x, y)
        return x, y

    async def _click_at(self, x, y):
        """Press where the cursor is. Playwright re-checks that the element is really there and receives the event."""
        await self._pause(0.12)
        loc, box = self._last
        fresh = await loc.bounding_box() or box
        pos = {'x': min(max(x - fresh['x'], 1), max(fresh['width'] - 1, 1)), 'y': min(max(y - fresh['y'], 1), max(fresh['height'] - 1, 1))}
        if self.touch:
            await loc.tap(position=pos, timeout=self.timeout)
        else:
            await loc.click(position=pos, timeout=self.timeout)
        await self._pause(0.25)

    async def _dead(self, coro):
        """Run something whose duration is waiting, not content; the editor cuts most of it."""
        t0 = self.tl.now() if self.tl else None
        result = await coro
        if self.tl:
            self.tl.dead(t0, self.tl.now())
        return result

    # ------------------------------------------------------------------ operations
    async def run(self, op: dict):
        name = op['op']
        handler = getattr(self, f'op_{name}', None)
        if handler is None:
            raise StudioError(f'unknown operation {name!r}')
        await handler(op)

    async def op_clear_session(self, op):
        await self.page.goto(self.base + '/robots.txt')
        await self.page.evaluate("() => { localStorage.clear(); sessionStorage.clear(); }")
        await self.page.context.clear_cookies()
        await self.page.evaluate(f"() => localStorage.setItem('eduignite_lang','{self.lang}')")

    async def op_goto(self, op):
        async def go():
            await self.page.goto(self.base + op['path'], wait_until='domcontentloaded')
            try:   # the French UI keeps asking the (offline) translator, so the network may never go idle
                await self.page.wait_for_load_state('networkidle', timeout=15000)
            except Exception:
                pass
            await self.page.wait_for_timeout(1200)   # let the page finish starting up (slow on a busy server)
            await self.page.evaluate('([x,y]) => window.__studioPlace && window.__studioPlace(x,y)', list(self.pos))
        await self._dead(go())

    async def op_goto_verify(self, op):
        """Open the page a phone shows after scanning the QR of the report card seen last."""
        for _ in range(60):   # the response body is read in the background
            if self.vars.get('verify_path'):
                break
            await asyncio.sleep(0.5)
        path = self.vars.get('verify_path')
        if not path:
            raise StudioError('no report card verification link was received yet')
        await self.op_goto({'path': path})

    async def op_expect(self, op):
        loc = self._resolve(op['sel'])

        async def wait():
            try:
                await loc.first.wait_for(state='visible', timeout=int(op.get('timeout', 20) * 1000))
            except Exception as exc:
                try:
                    seen = (await self.page.evaluate("() => { const d=document.querySelector('[role=dialog]'); const t=document.querySelector('[role=status],[data-radix-toast-viewport]'); return 'dialog=' + (d ? d.innerText.slice(0,160) : 'none') + ' | toast=' + (t ? t.innerText.slice(0,120) : 'none'); }")).replace(chr(10), ' ')
                except Exception:  # noqa: BLE001
                    seen = ''
                raise StudioError(f"expected to see {op['sel']!r} but it never appeared (page: {self.page.url}) {seen}") from exc
        await self._dead(wait())
        await self._pause(0.3)

    async def op_scroll_by(self, op):
        """Scroll the main content smoothly by `px` pixels over `s` seconds (what a person scrolling a page looks like)."""
        px, secs = float(op['px']), max(0.2, float(op['s']))
        steps = max(2, int(secs * 30))
        prev = 0.0
        for i in range(1, steps + 1):
            target = px * ease(i / steps)
            delta, prev = target - prev, target
            await self.page.evaluate("""d => {
              const cx = innerWidth / 2, cy = innerHeight / 2;
              let e = document.elementFromPoint(cx, cy);
              while (e && e !== document.body) {
                const o = getComputedStyle(e).overflowY;
                if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight + 2) { e.scrollBy(0, d); return; }
                e = e.parentElement;
              }
              window.scrollBy(0, d);
            }""", delta)
            await asyncio.sleep(secs / steps)

    async def op_hold(self, op):
        await self._pause(float(op['s']))

    async def op_click(self, op):
        loc = self._resolve(op['sel'])
        x, y = await self._target(loc, op['sel'])
        await self._click_at(x, y)

    async def op_type(self, op):
        loc = self._resolve(op['sel'])
        text = fill_vars(pick(op['text'], self.lang), self.vars)
        x, y = await self._target(loc, op['sel'])
        await self._click_at(x, y)
        if not self.human:
            await loc.fill(text)
            return
        await loc.fill('')
        per_char = 0.075 if len(text) < 30 else 0.045
        for ch in text:
            await self.page.keyboard.type(ch)
            await asyncio.sleep(max(0.02, self.rng.gauss(per_char, per_char * 0.35)))
        await self._pause(0.3)

    async def op_set_number(self, op):
        loc = self._resolve(op['sel'])
        x, y = await self._target(loc, op['sel'])
        await self._click_at(x, y)
        await loc.fill(str(op['value']))
        await self._pause(0.3)

    async def op_choose(self, op):
        trigger = self._resolve(op['sel'])
        option = self.page.get_by_role('option', name=pattern(pick(op['option'], self.lang)))
        # Opening a list can fail when a pointer click is not registered (busy or headless server). Try three ways, in
        # order: the pointer click used for the recording, Playwright's own click, and the keyboard (Enter opens it).
        opened = None
        notes = []
        for attempt, how in enumerate(('pointer', 'playwright click', 'keyboard')):
            try:
                if how == 'pointer':
                    x, y = await self._target(trigger, op['sel'])
                    await self._click_at(x, y)
                elif how == 'playwright click':
                    await trigger.click(timeout=5000)
                else:
                    await trigger.focus()
                    await self.page.keyboard.press('Enter')
                await option.first.wait_for(state='visible', timeout=6000)
                opened = how
                break
            except Exception as exc:  # noqa: BLE001 - try the next way
                try:
                    st = await self.page.evaluate(
                        "() => { const c=document.querySelector('button[role=combobox]');"
                        " return [c&&c.getAttribute('aria-expanded'), document.querySelectorAll('[role=listbox]').length,"
                        " document.querySelectorAll('[role=option]').length, document.readyState,"
                        " !!document.querySelector('[data-radix-popper-content-wrapper]')].join('/'); }")
                except Exception as e2:  # noqa: BLE001
                    st = f'eval failed {type(e2).__name__}'
                notes.append(f'{how}: {type(exc).__name__} state={st}')
                await self.page.keyboard.press('Escape')
                await self.page.wait_for_timeout(1200)
        print(f"[studio] list {op['sel']!r} opened by: {opened or 'nothing worked'} | {'; '.join(notes)} | console: {self._console[-3:]}", flush=True)
        try:
            await self._visible(option.first, f"option {op['option']!r}")
        except StudioError as exc:
            raise StudioError('OPEN ATTEMPTS [' + '; '.join(notes) + f'] console={self._console[-3:]} || {exc}') from exc
        ox, oy = await self._target(option.first, f"option {op['option']!r}", focus=False)
        await self._click_at(ox, oy)
        await self._pause(0.2)

    async def op_check(self, op):
        loc = self._resolve(op['sel'])
        x, y = await self._target(loc, op['sel'])
        await self._click_at(x, y)

    async def op_check_all(self, op):
        in_dialog = op['sel'].startswith('dlg>')
        scope = self.page.get_by_role('dialog').last if in_dialog else self.page
        boxes = scope.get_by_role('checkbox')
        n = await boxes.count()
        if n == 0:
            raise StudioError(f"no checkbox found for {op['sel']!r}")
        for i in range(n):
            box = boxes.nth(i)
            if await box.get_attribute('aria-checked') == 'true' or await box.is_checked():
                continue
            x, y = await self._target(box, f'{op["sel"]}[{i}]', focus=(i == 0))
            await self._click_at(x, y)

    async def op_scroll_to(self, op):
        loc = self._resolve(op['sel'])
        await self._visible(loc, op['sel'])
        if self.human:
            await loc.evaluate("e => e.scrollIntoView({behavior:'smooth',block:'start'})")
            await asyncio.sleep(1.0)
        else:
            await loc.scroll_into_view_if_needed()

    async def op_capture(self, op):
        loc = self._resolve(op['sel'])
        await self._visible(loc, op['sel'])
        text = await loc.inner_text()
        m = re.search(op['regex'], text)
        if not m:
            raise StudioError(f"could not read {op['var']!r} from {op['sel']!r}")
        self.vars[op['var']] = m.group(1)
        self.observed.append({'captured': op['var'], 'shape': re.sub(r'[0-9]', '9', m.group(1))})

    async def op_login(self, op):
        user = fill_vars(op['user'], self.vars)
        password = fill_vars(op['password'], self.vars)
        if '/login' not in self.page.url:
            await self.op_goto({'path': '/login'})
        await self.op_expect({'sel': 'css:button[type=submit]'})
        await self.op_type({'sel': 'css:input@0', 'text': user})
        await self.op_type({'sel': 'css:input[type=password]@0', 'text': password})
        await self.op_click({'sel': 'css:button[type=submit]'})

        async def landed():
            await self.page.wait_for_url(lambda u: '/dashboard' in u or '/welcome' in u, timeout=30000)
            try:
                await self.page.wait_for_load_state('networkidle', timeout=8000)
            except Exception:
                pass
        await self._dead(landed())
        if '/welcome' in self.page.url:
            await self.op_goto({'path': '/dashboard'})
