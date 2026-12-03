/* EduIgnite commercial stage: a deterministic scene graph. seek(t) positions everything for time t (seconds) and resolves when
   every changed screen image has decoded, so the renderer can screenshot frame after frame with no timing drift. */
(function () {
  const P = window.PLAN, W = P.W, H = P.H, V = H > W, U = Math.min(W, H) / 1080;
  const stage = document.getElementById('stage');
  stage.style.width = W + 'px'; stage.style.height = H + 'px';
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const seg = (t, a, b) => clamp((t - a) / (b - a));
  const E = {
    out3: t => 1 - Math.pow(1 - t, 3), out4: t => 1 - Math.pow(1 - t, 4), in3: t => t * t * t,
    io: t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
    back: t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    spring: t => t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.exp(-7 * t) * Math.cos(11 * t),
  };
  function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
  function el(tag, cls, parent, css) { const e = document.createElement(tag); if (cls) e.className = cls; if (css) e.style.cssText = css; if (parent) parent.appendChild(e); return e; }
  function T(o) { return `translate3d(${o.x || 0}px,${o.y || 0}px,${o.z || 0}px) rotateX(${o.rx || 0}deg) rotateY(${o.ry || 0}deg) rotateZ(${o.rz || 0}deg) scale(${o.s == null ? 1 : o.s})`; }
  const pending = [];

  // ----------------------------------------------------------------------------------------------- screen footage
  function frameUrl(clip, t) {
    const fr = clip.frames; if (!fr.length) return '';
    if (t <= fr[0][0]) return fr[0][1];
    let lo = 0, hi = fr.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (fr[m][0] <= t) lo = m; else hi = m - 1; }
    return fr[lo][1];
  }
  function bindScreen(img) {
    return { img, cur: '', set(url) { if (url && url !== this.cur) { this.cur = url; img.src = url; pending.push(img.decode().catch(() => {})); } } };
  }

  // ----------------------------------------------------------------------------------------------- background (persistent)
  const bg = el('div', '', stage); bg.id = 'bg';
  bg.style.background = 'linear-gradient(160deg,#10243a 0%,#0b1c2e 55%,#081523 100%)';
  const blobs = [
    { c: 'rgba(38,80,122,.95)', r: .55, x: .15, y: .2, ax: .10, ay: .08, f: .21 },
    { c: 'rgba(103,208,228,.34)', r: .42, x: .85, y: .35, ax: .09, ay: .12, f: .17 },
    { c: 'rgba(52,112,170,.55)', r: .5, x: .5, y: .95, ax: .12, ay: .06, f: .13 },
  ].map((b, i) => { const e = el('div', 'blob', bg); const d = b.r * Math.max(W, H); e.style.width = e.style.height = d + 'px'; e.style.background = `radial-gradient(closest-side,${b.c},transparent)`; return { ...b, e, d, i }; });
  const grid = el('div', 'grid', bg); grid.style.transform = 'perspective(900px) rotateX(68deg)';
  const R = rng(7), dots = [];
  for (let i = 0; i < 46; i++) { const s = (1 + R() * 3) * U, e = el('div', 'dot', bg); e.style.width = e.style.height = s + 'px'; dots.push({ e, x: R(), y: R(), z: .3 + R() * .9, ph: R() * 6.28, s }); }
  el('div', 'vig', bg);
  function updateBg(g) {
    blobs.forEach(b => { b.e.style.transform = `translate(${(b.x + Math.sin(g * b.f + b.i) * b.ax) * W - b.d / 2}px,${(b.y + Math.cos(g * b.f * 1.3 + b.i) * b.ay) * H - b.d / 2}px)`; });
    grid.style.backgroundPosition = `0px ${(g * 38) % 90}px`;
    dots.forEach(d => { const y = ((d.y - g * 0.012 * d.z) % 1 + 1) % 1; d.e.style.transform = `translate(${d.x * W + Math.sin(g * .5 + d.ph) * 14 * U}px,${y * H}px)`; d.e.style.opacity = (.25 + .45 * Math.abs(Math.sin(g * .8 + d.ph))) * d.z; });
  }

  // ----------------------------------------------------------------------------------------------- text helpers
  function words(parent, text, cls, css) {
    const box = el('div', cls || '', parent, css); const out = [];
    text.split(/(\s+)/).forEach(tok => {
      if (!tok.trim()) { box.appendChild(document.createTextNode(' ')); return; }
      const hl = /^\*.*\*[.,!?]?$/.test(tok); const w = el('span', 'word' + (hl ? ' cy' : ''), box); w.textContent = tok.replace(/\*/g, ''); out.push(w);
    });
    return { box, spans: out };
  }
  function reveal(spans, t, t0, stag, dur) {
    spans.forEach((w, i) => { const p = E.out4(seg(t, t0 + i * stag, t0 + i * stag + dur)); w.style.opacity = p; w.style.transform = `translateY(${(1 - p) * .55}em) rotateX(${(1 - p) * 45}deg)`; });
  }
  function chipEl(parent, text, size) {
    const c = el('div', 'chip', parent, `font-size:${size}px;padding:${size * .42}px ${size * .8}px ${size * .42}px ${size * .5}px;position:relative`);
    const i = el('i', '', c, `width:${size * 1.25}px;height:${size * 1.25}px;font-size:${size * .8}px`); i.textContent = '✓';
    const s = el('span', '', c); s.textContent = text; return c;
  }
  function popChip(c, t, t0) { const p = E.spring(seg(t, t0, t0 + .7)); c.style.opacity = clamp(seg(t, t0, t0 + .18)); c.style.transform = `translateY(${(1 - p) * 26 * U}px) scale(${.6 + .4 * p})`; }

  // ----------------------------------------------------------------------------------------------- devices
  function phone(parent, w, clip, clipOffset) {
    const bz = w * .042, r = w * .15, sw = w - 2 * bz, sh = sw / .462, h = sh + 2 * bz;
    const d = el('div', 'dev ph', parent, `width:${w}px;height:${h}px`);
    [[-9, '#141b24'], [-5, '#1d2631']].forEach(([z, c]) => { const rim = el('div', 'rim', d, `border-radius:${r}px;background:${c};transform:translateZ(${z}px)`); });
    const front = el('div', 'front', d, `border-radius:${r}px;transform:translateZ(0)`);
    const scr = el('div', 'scr', d, `left:${bz}px;top:${bz}px;width:${sw}px;height:${sh}px;border-radius:${r - bz}px;transform:translateZ(1px)`);
    const img = el('img', '', scr); const b = bindScreen(img);
    el('div', 'isl', d, `left:${w / 2 - w * .13}px;top:${bz + w * .03}px;width:${w * .26}px;height:${w * .07}px;transform:translateZ(2px)`);
    const glare = el('div', 'glare', d, `border-radius:${r}px;transform:translateZ(3px)`);
    return { root: d, w, h, scr: b, glare, clip, off: clipOffset || 0, kind: 'phone' };
  }
  function laptop(parent, w, clip, clipOffset) {
    const sb = w * .02, sw = w - 2 * sb, sh = sw * 864 / 1536, h = sh + 2 * sb;
    const d = el('div', 'dev lap', parent, `width:${w}px;height:${h + w * .08}px`);
    const lid = el('div', 'lid', d, `left:0;top:0;width:${w}px;height:${h}px`);
    el('div', 'lidb', lid); el('div', 'lidf', lid, `border-radius:${w * .014}px`);
    const scr = el('div', 'scr', lid, `left:${sb}px;top:${sb}px;width:${sw}px;height:${sh}px;transform:translateZ(1px)`);
    const img = el('img', '', scr); const b = bindScreen(img);
    el('div', 'base', d, `left:${-w * .06}px;top:${h}px;width:${w * 1.12}px;height:${w * .07}px;clip-path:polygon(4% 0,96% 0,100% 100%,0 100%);border-radius:0 0 ${w * .02}px ${w * .02}px`);
    el('div', 'notch', d, `top:${h}px;width:${w * .16}px;height:${w * .012}px;border-radius:0 0 ${w * .01}px ${w * .01}px`);
    const glare = el('div', 'glare', scr, '');
    return { root: d, lid, w, h: h + w * .08, scr: b, glare, clip, off: clipOffset || 0, kind: 'laptop' };
  }
  function feed(dev, localT, speed) {
    const clip = P.clips[dev.clip]; if (!clip) return;
    dev.scr.set(frameUrl(clip, dev.off + localT * (speed || 1)));
  }
  function shadowFor(parent, w, h, x, y) { return el('div', 'shadow', parent, `width:${w}px;height:${h}px;left:${x - w / 2}px;top:${y - h / 2}px`); }
  function glareSet(dev, ry) { const p = 50 - ry * 2.2; dev.glare.style.background = `linear-gradient(115deg,rgba(255,255,255,0) ${p - 22}%,rgba(255,255,255,.16) ${p}%,rgba(255,255,255,0) ${p + 22}%)`; }

  // ----------------------------------------------------------------------------------------------- scenes
  const scenes = [];
  function mkScene(spec) { const e = el('div', 'scene', stage); const s = { spec, e, start: spec.start, dur: spec.dur, update: null }; scenes.push(s); return s; }

  function hookScene(spec) {
    const s = mkScene(spec), c = el('div', 'layer3d', s.e);
    const R2 = rng(11), papers = [];
    for (let i = 0; i < 18; i++) { const w = (150 + R2() * 130) * U, e = el('div', 'paper', c, `width:${w}px;height:${w * 1.3}px`); for (let k = 0; k < 6; k++) el('u', '', e); papers.push({ e, x: R2(), sp: .1 + R2() * .16, off: R2(), rot: (R2() - .5) * 360, rs: (R2() - .5) * 90, z: -400 + R2() * 700 }); }
    const txt = el('div', 'abs', s.e, 'inset:0'); const lines = spec.lines.map(t => { const b = el('div', 'abs', txt, `left:0;right:0;top:${H * .5}px;transform:translateY(-50%);text-align:center;padding:0 ${W * .08}px;perspective:900px`); const w = words(b, t, 'h1', `font-size:${(V ? 104 : 118) * U}px`); return { b, w }; });
    const closer = el('div', 'abs', txt, `left:0;right:0;top:${H * .5}px;transform:translateY(-50%);text-align:center;padding:0 ${W * .09}px;perspective:900px`);
    const cw = words(closer, spec.closer, 'h1', `font-size:${(V ? 84 : 92) * U}px`);
    const cues = spec.cues, endLines = cues[cues.length - 1];
    s.update = (t, g) => {
      papers.forEach(p => { const y = ((p.off + t * p.sp) % 1.3) * (H + 400 * U) - 260 * U; const fade = 1 - seg(t, endLines - .2, endLines + .6); p.e.style.opacity = .9 * fade; p.e.style.transform = `translate3d(${p.x * W - 100 * U}px,${y}px,${p.z}px) rotateZ(${p.rot + t * p.rs}deg) rotateX(${t * 40}deg)`; });
      lines.forEach((l, i) => {
        const a = cues[i], b = i + 1 < cues.length ? cues[i + 1] : endLines;
        const inP = seg(t, a, a + .5), outP = seg(t, b - .05, b + .3);
        l.b.style.opacity = (t >= a && t < b + .32) ? 1 : 0;
        reveal(l.w.spans, t, a, .08, .5);
        l.b.style.transform = `translateY(-50%) translateY(${-outP * 40 * U}px) scale(${1 + .06 * inP - outP * .04})`; l.b.style.filter = outP > 0 ? `blur(${outP * 6}px)` : 'none'; l.b.style.opacity *= (1 - outP);
      });
      const cp = seg(t, endLines, endLines + .5); closer.style.opacity = cp > 0 ? 1 : 0; reveal(cw.spans, t, endLines, .07, .55);
    };
  }

  function logoBlock(parent, size, css) {
    const l = el('div', 'logo abs', parent, `font-size:${size}px;left:0;right:0;text-align:center;${css || ''};background-clip:text;-webkit-background-clip:text`);
    l.innerHTML = 'Edu<b>Ignite</b>'; return l;
  }

  function revealScene(spec) {
    const s = mkScene(spec), c = el('div', 'layer3d', s.e);
    const logo = logoBlock(c, (V ? 150 : 170) * U, `top:${H * .5 - 100 * U}px`);
    const sweep = el('div', 'abs', c, `top:${H * .5 - 130 * U}px;height:${260 * U}px;width:${160 * U}px;background:linear-gradient(100deg,transparent,rgba(255,255,255,.85),transparent);mix-blend-mode:overlay;transform:skewX(-18deg)`);
    const sub = words(c, spec.sub, 'h1', `position:absolute;left:0;right:0;top:${H * .5 + 60 * U}px;text-align:center;font-size:${(V ? 46 : 46) * U}px;font-weight:700;color:rgba(255,255,255,.88);letter-spacing:-.01em;padding:0 ${W * .1}px;perspective:900px`);
    const pw = V ? W * .5 : W * .2; const ph = phone(c, pw, 'dash_p'); const lw = V ? W * .8 : W * .5; const lp = laptop(c, lw, 'dash_l');
    const shA = shadowFor(c, lw * .9, 60 * U, 0, 0), shB = shadowFor(c, pw * .9, 40 * U, 0, 0);
    s.update = (t, g) => {
      const lp1 = E.out3(seg(t, .15, .9)); logo.style.opacity = lp1; logo.style.transform = `translateY(${(1 - lp1) * 30 * U}px) scale(${.82 + .18 * lp1})`;
      sweep.style.transform = `translateX(${-200 * U + seg(t, .5, 1.5) * (W + 400 * U)}px) skewX(-18deg)`; sweep.style.opacity = seg(t, .5, .6) * (1 - seg(t, 1.4, 1.5));
      const up = E.io(seg(t, 1.5, 2.3)); const ly = (H * .5 - 100 * U) + up * (V ? -H * .35 : -H * .36);
      logo.style.top = ly + 'px'; logo.style.fontSize = ((V ? 150 : 170) * U) * (1 - up * .42) + 'px';
      sub.box.style.top = (H * .5 + 60 * U + up * (V ? -H * .33 : -H * .36) + (1 - up) * 0) + 'px'; reveal(sub.spans, t, .9, .09, .55); sub.box.style.opacity = 1;
      const dp = E.out4(seg(t, 1.7, 3.0)), br = Math.sin(g * .7);
      const cxL = V ? W * .5 : W * .38, cyL = V ? H * .56 : H * .6, cxP = V ? W * .5 + W * .22 : W * .72, cyP = V ? H * .70 : H * .6;
      lp.root.style.transform = T({ x: cxL - lp.w / 2, y: cyL - lp.h / 2 + (1 - dp) * H * .5 + br * 6 * U, z: 0, rx: 4, ry: (V ? -10 : -16) + br * 3 + (1 - dp) * 30, s: 1 });
      lp.lid.style.transform = `rotateX(${(1 - E.io(seg(t, 1.8, 3.2))) * 82 + 6}deg)`; lp.root.style.opacity = dp;
      ph.root.style.transform = T({ x: cxP - ph.w / 2, y: cyP - ph.h / 2 + (1 - dp) * H * .6 - br * 8 * U, z: 140, rx: 3, ry: -22 + br * 4 + (1 - dp) * 40, rz: 3 });
      ph.root.style.opacity = E.out3(seg(t, 2.0, 3.0));
      shA.style.opacity = dp * .7; shA.style.transform = `translate(${cxL}px,${cyL + lp.h * .62}px)`; shB.style.opacity = dp * .5; shB.style.transform = `translate(${cxP + 40 * U}px,${cyP + ph.h * .5}px)`;
      feed(lp, Math.max(0, t - 1.8)); feed(ph, Math.max(0, t - 1.8)); glareSet(ph, -22 + br * 4); glareSet(lp, -16);
    };
  }

  function featureScene(spec) {
    const s = mkScene(spec), c = el('div', 'layer3d', s.e);
    const colW = V ? W * .86 : W * .37, left = V ? W * .07 : W * .07, top = V ? H * .075 : H * .2;
    const col = el('div', 'abs', c, `left:${left}px;top:${top}px;width:${colW}px;display:flex;flex-direction:column;gap:${18 * U}px;perspective:1000px`);
    const tag = el('div', 'tag', col, `font-size:${24 * U}px`); tag.textContent = spec.tag;
    const probBox = el('div', 'abs', col, 'position:relative;width:fit-content'); const prob = el('div', 'h1', probBox, `font-size:${(V ? 52 : 46) * U}px;color:rgba(255,255,255,.5)`); prob.textContent = spec.problem;
    const strike = el('div', 'abs', probBox, `left:-4px;top:55%;height:${6 * U}px;background:#ff6b7a;border-radius:4px;width:0`);
    const ben = words(col, spec.benefit, 'h1', `font-size:${(V ? 84 : 80) * U}px;perspective:900px`);
    const chipsBox = el('div', '', col, `display:flex;flex-wrap:wrap;gap:${14 * U}px;margin-top:${10 * U}px`);
    const chips = spec.chips.map(t => chipEl(chipsBox, t, (V ? 30 : 30) * U));
    const devs = [], shs = [];
    spec.devices.forEach((d, i) => {
      const both = spec.devices.length > 1;
      let w;
      if (d.kind === 'laptop') w = V ? W * (both ? .9 : .92) : W * (both ? .44 : .52); else w = V ? W * (both ? .34 : .5) : W * (both ? .15 : .21);
      const dev = d.kind === 'laptop' ? laptop(c, w, d.clip, d.off) : phone(c, w, d.clip, d.off); dev.cfg = d; dev.i = i; devs.push(dev); shs.push(shadowFor(c, dev.w * .9, 50 * U, 0, 0));
    });
    s.update = (t, g) => {
      tag.style.opacity = seg(t, .05, .4); const pr = E.out3(seg(t, .2, .7)); prob.style.opacity = pr * (1 - .5 * seg(t, 1.0, 1.5)) ; prob.style.transform = `translateY(${(1 - pr) * 20}px)`;
      strike.style.width = (seg(t, .95, 1.35) * 100) + '%'; strike.style.opacity = 1 - seg(t, 1.9, 2.2);
      prob.style.opacity = pr * (1 - .75 * seg(t, 1.4, 2.0));
      reveal(ben.spans, t, 1.15, .1, .6);
      chips.forEach((ch, i) => popChip(ch, t, spec.chipTimes[i]));
      const br = Math.sin(g * .6), enter = E.out4(seg(t, .3, 1.3));
      devs.forEach((dev, i) => {
        const both = devs.length > 1, isLap = dev.kind === 'laptop';
        let cx, cy, ry, rx, z = 0, rz = 0;
        if (V) { cx = W * .5; cy = both ? (isLap ? H * .5 : H * .59) : H * .5; if (both && !isLap) { cx = W * .74; z = 160; } ry = isLap ? -12 : -18; rx = 5; rz = isLap ? 0 : 3; }
        else { cx = both ? (isLap ? W * .66 : W * .865) : W * .72; cy = both ? (isLap ? H * .5 : H * .62) : H * .52; if (both && !isLap) z = 160; ry = isLap ? -17 : -18; rx = 5; rz = isLap ? 0 : 3; }
        ry += br * 3 + (1 - enter) * 40 * (i ? 1 : -1); const e2 = Math.min(1, enter + i * -.0);
        dev.root.style.opacity = clamp(enter * 1.4);
        const sc = spec.zoom ? 1 + .05 * seg(t, 0, spec.dur) : 1;
        dev.root.style.transform = T({ x: cx - dev.w / 2 + (1 - enter) * W * .25, y: cy - dev.h / 2 + br * 7 * U * (i ? -1 : 1), z, rx, ry, rz, s: sc });
        if (isLap) dev.lid.style.transform = `rotateX(${(1 - E.io(seg(t, .3, 1.1))) * 60 + 6}deg)`;
        shs[i].style.opacity = enter * .55; shs[i].style.transform = `translate(${cx + 30 * U}px,${cy + dev.h * .52}px)`;
        glareSet(dev, ry); feed(dev, t, dev.cfg.speed);
      });
    };
  }

  function rolesScene(spec) {
    const s = mkScene(spec), c = el('div', 'layer3d', s.e);
    const hd = words(c, spec.headline, 'h1', `position:absolute;left:${W * .07}px;width:${W * .86}px;top:${V ? H * .08 : H * .07}px;font-size:${(V ? 74 : 72) * U}px;text-align:center;perspective:900px`);
    const pw = V ? W * .5 : W * .175, ph = phone(c, pw, 'dash_p'); const sh = shadowFor(c, pw, 50 * U, 0, 0);
    const chips = spec.roles.map(r => { const e = el('div', 'chip', c, `font-size:${(V ? 36 : 36) * U}px;padding:${14 * U}px ${28 * U}px`); e.textContent = r; return e; });
    s.update = (t, g) => {
      reveal(hd.spans, t, .1, .09, .55);
      const cx = W * .5, cy = V ? H * .55 : H * .6, enter = E.out4(seg(t, .2, 1.1)), br = Math.sin(g * .7);
      ph.root.style.transform = T({ x: cx - ph.w / 2, y: cy - ph.h / 2 + (1 - enter) * H * .4, z: 40, rx: 4, ry: br * 8, rz: 0 }); ph.root.style.opacity = enter; feed(ph, t); glareSet(ph, br * 8);
      sh.style.opacity = enter * .5; sh.style.transform = `translate(${cx}px,${cy + ph.h * .5}px)`;
      chips.forEach((e, i) => {
        const n = chips.length, a = (i / n) * Math.PI * 2 + g * .35 - Math.PI / 2, rx2 = V ? W * .42 : W * .3, ry2 = V ? H * .27 : H * .27;
        const px = cx + Math.cos(a) * rx2, py = cy + Math.sin(a) * ry2, depth = (Math.sin(a) + 1) / 2;
        const p = E.spring(seg(t, .5 + i * .14, 1.3 + i * .14));
        e.style.opacity = clamp(seg(t, .5 + i * .14, .75 + i * .14)); e.style.transform = `translate3d(${px - e.offsetWidth / 2}px,${py - e.offsetHeight / 2}px,${depth * 120 - 60}px) scale(${(.6 + .4 * p) * (.85 + .25 * depth)})`;
      });
    };
  }

  function ctaScene(spec) {
    const s = mkScene(spec), c = el('div', 'layer3d', s.e);
    const ring = [0, 1, 2].map(i => el('div', 'abs', c, `border:${3 * U}px solid rgba(103,208,228,.5);border-radius:50%;left:${W / 2}px;top:${H * .38}px;width:0;height:0`));
    const logo = logoBlock(c, (V ? 170 : 190) * U, `top:${H * .38 - 110 * U}px`);
    const hd = words(c, spec.headline, 'h1', `position:absolute;left:${W * .08}px;width:${W * .84}px;top:${H * .38 + 150 * U}px;text-align:center;font-size:${(V ? 66 : 64) * U}px;perspective:900px`);
    const pill = el('div', 'chip', c, `font-size:${(V ? 52 : 50) * U}px;padding:${22 * U}px ${52 * U}px;left:50%;top:${H * .38 + (V ? 440 : 330) * U}px;background:#67d0e4;color:#06202e;transform:translateX(-50%)`); pill.textContent = spec.url;
    const sub = el('div', 'abs', c, `left:0;right:0;top:${H * .38 + (V ? 560 : 440) * U}px;text-align:center;font-size:${30 * U}px;font-weight:600;color:rgba(255,255,255,.7);letter-spacing:.02em`); sub.textContent = spec.sub;
    s.update = (t, g) => {
      const lp = E.out3(seg(t, .1, .8)); logo.style.opacity = lp; logo.style.transform = `translateY(${(1 - lp) * 30 * U}px) scale(${.85 + .15 * lp})`;
      ring.forEach((r, i) => { const p = ((t * .5 + i / 3) % 1), d = p * W * 1.1; r.style.width = r.style.height = d + 'px'; r.style.left = (W / 2 - d / 2) + 'px'; r.style.top = (H * .38 - d / 2) + 'px'; r.style.opacity = (1 - p) * .5; });
      reveal(hd.spans, t, .8, .09, .55);
      const pp = E.spring(seg(t, 2.0, 2.8)); pill.style.opacity = clamp(seg(t, 2.0, 2.3)); pill.style.transform = `translateX(-50%) scale(${(.7 + .3 * pp) * (1 + .03 * Math.sin(g * 4))})`;
      sub.style.opacity = seg(t, 2.6, 3.2);
    };
  }

  const BUILD = { hook: hookScene, reveal: revealScene, feature: featureScene, roles: rolesScene, cta: ctaScene };
  P.scenes.forEach(sp => BUILD[sp.type](sp));

  // ----------------------------------------------------------------------------------------------- transitions
  const wipes = [];
  for (let i = 1; i < scenes.length; i++) {
    const w1 = el('div', 'wipe', stage, 'background:linear-gradient(100deg,#67d0e4 0,#67d0e4 2.5%,#26507a 2.5%,#0e2238 100%);left:0'); w1.style.transform = 'translateX(-140%) skewX(-14deg)';
    const w2 = el('div', 'wipe', stage, 'background:rgba(255,255,255,.9);width:6%;left:0'); w2.style.transform = 'translateX(-140%) skewX(-14deg)';
    wipes.push({ w1, w2, b: scenes[i].start });
  }
  const flash = el('div', 'flash', stage);

  window.seek = async function (g) {
    pending.length = 0;
    updateBg(g);
    scenes.forEach((s, i) => {
      const t = g - s.start, vis = t >= 0 && t < s.dur + (i < scenes.length - 1 ? .32 : 0.001) && !(i > 0 && g < s.start);
      const ended = i < scenes.length - 1 && g >= s.start + s.dur;
      s.e.style.opacity = (g >= s.start - .0001 && !(ended && g > s.start + s.dur + .32)) ? 1 : 0;
      if (g < s.start || (g > s.start + s.dur + .34 && i < scenes.length - 1)) { s.e.style.opacity = 0; return; }
      const lt = clamp(t, 0, s.dur); s.update(lt, g);
      const into = 1 + .05 * (1 - E.out3(seg(t, 0, .7))), outo = 1 + .05 * seg(t, s.dur - .05, s.dur + .32);
      s.e.style.transform = `scale(${t < .7 ? into : outo})`; s.e.style.transformOrigin = '50% 50%';
    });
    wipes.forEach(w => {
      const p = seg(g, w.b - .34, w.b + .34), x = -140 + 240 * E.io(p), x2 = -140 + 240 * E.io(seg(g, w.b - .34 + .05, w.b + .34 + .05));
      w.w1.style.transform = `translateX(${x}%) skewX(-14deg)`; w.w2.style.transform = `translateX(${x2 * 16 + 0}%) skewX(-14deg)`;
      w.w1.style.display = (p <= 0 || p >= 1) ? 'none' : 'block'; w.w2.style.display = (p <= 0 || p >= 1) ? 'none' : 'block';
    });
    // Never wait forever for an image or a frame: a stalled decode or a throttled animation frame must not freeze a render.
    await Promise.race([Promise.all(pending), new Promise(r => setTimeout(r, 5000))]);
    await new Promise(r => { let d = false; const f = () => { if (!d) { d = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 300); });
  };
  window.__ready = true;
})();
