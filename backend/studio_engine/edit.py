"""EDIT stage (ffmpeg): frames -> screen video with smooth zoom, phone frame, cards, transitions, captions, mix, final encode."""
from __future__ import annotations

import bisect
import subprocess
from pathlib import Path

from .errors import StudioError

FPS = 30
XFADE = 0.45
INTRO_S, CHAPTER_S, OUTRO_S = 3.4, 2.4, 3.6


# --------------------------------------------------------------------------- ffmpeg runner
def ffmpeg_cmd(args: list, threads: int = 2) -> list:
    """Low priority, bounded threads: the studio must never starve the live site."""
    return ['nice', '-n', '19', 'ffmpeg', '-hide_banner', '-nostats', '-loglevel', 'error', '-y', '-threads', str(threads), *args]


def run_ffmpeg(args: list, threads: int = 2) -> None:
    proc = subprocess.run(ffmpeg_cmd(args, threads), capture_output=True, text=True)
    if proc.returncode != 0:
        raise StudioError(f'ffmpeg failed: {proc.stderr.strip()[-400:]}', stage='edit')


# --------------------------------------------------------------------------- time mapping (dead time is cut)
def kept_segments(total: float, dead: list, keep_tail: float = 0.5) -> list:
    """Remove waiting time (page loads...) but keep the last `keep_tail` seconds of each wait so the new page arrives."""
    cuts = []
    for a, b in sorted(dead):
        a2, b2 = a, b - keep_tail
        if b2 - a2 <= 0.15:
            continue
        if cuts and a2 <= cuts[-1][1]:
            cuts[-1] = (cuts[-1][0], max(cuts[-1][1], b2))
        else:
            cuts.append((a2, b2))
    segs, pos = [], 0.0
    for a, b in cuts:
        if a > pos:
            segs.append((pos, a))
        pos = max(pos, b)
    if total > pos:
        segs.append((pos, total))
    return segs


class TimeMap:
    def __init__(self, segments: list):
        self.segs = segments
        self.cum = []
        c = 0.0
        for a, b in segments:
            self.cum.append(c)
            c += b - a
        self.total = c
        self._starts = [a for a, _ in segments]

    def rec_to_out(self, t: float) -> float:
        i = bisect.bisect_right(self._starts, t) - 1
        if i < 0:
            return 0.0
        a, b = self.segs[i]
        if t <= b:
            return self.cum[i] + (t - a)
        return self.cum[i + 1] if i + 1 < len(self.segs) else self.total

    def out_to_rec(self, u: float) -> float:
        i = bisect.bisect_right(self.cum, u) - 1
        i = max(0, min(i, len(self.segs) - 1))
        return self.segs[i][0] + (u - self.cum[i])


# --------------------------------------------------------------------------- camera (zoom on the active element)
def smootherstep(x: float) -> float:
    x = max(0.0, min(1.0, x))
    return x * x * x * (x * (x * 6 - 15) + 10)


def camera_keyframes(focus: list, steps: list, vw: float, vh: float, *, max_zoom: float, width_share: float) -> list:
    """Keyframes (t, cx, cy, z) in recording time, CSS pixel coordinates."""
    kf = [(0.0, vw / 2, vh / 2, 1.0)]
    cur = kf[0]
    step_ends = sorted(s['end'] for s in steps)

    def add(t, cx, cy, z):
        nonlocal cur
        if t <= kf[-1][0]:
            t = kf[-1][0] + 0.01
        cur = (t, cx, cy, z)
        kf.append(cur)

    for e in sorted(focus, key=lambda e: e['t']):
        z = max(1.0, min(max_zoom, vw * width_share / max(e['w'], 1.0)))
        cx, cy = e['x'] + e['w'] / 2, e['y'] + e['h'] / 2
        # a step ended since the last keyframe: ease back to the full view first
        ended = [t for t in step_ends if kf[-1][0] < t < e['t'] - 0.7]
        if ended:
            add(ended[0] + 0.1, cur[1], cur[2], cur[3])
            add(ended[0] + 0.7, vw / 2, vh / 2, 1.0)
        half_w, half_h = vw / cur[3] / 2, vh / cur[3] / 2
        inside = abs(cx - cur[1]) < half_w * 0.55 and abs(cy - cur[2]) < half_h * 0.55
        if inside and cur[3] > 1.0:
            continue                      # still comfortably in view: do not move the camera
        add(max(kf[-1][0] + 0.01, e['t']), cur[1], cur[2], cur[3])
        add(e['t'] + 0.9, cx, cy, z)
    if step_ends:
        add(max(kf[-1][0] + 0.01, step_ends[-1] + 0.1), cur[1], cur[2], cur[3])
        add(step_ends[-1] + 0.8, vw / 2, vh / 2, 1.0)
    return kf


def camera_at(kf: list, t: float):
    if t <= kf[0][0]:
        return kf[0][1:]
    i = bisect.bisect_right([k[0] for k in kf], t) - 1
    if i >= len(kf) - 1:
        return kf[-1][1:]
    (t0, x0, y0, z0), (t1, x1, y1, z1) = kf[i], kf[i + 1]
    p = smootherstep((t - t0) / max(t1 - t0, 1e-6))
    return (x0 + (x1 - x0) * p, y0 + (y1 - y0) * p, z0 + (z1 - z0) * p)


def write_camera_commands(path: Path, kf: list, tmap: TimeMap, vw: float, vh: float, out_w: int, out_h: int) -> None:
    """One sendcmd line per output frame: scale to out*z, then crop a fixed out_w x out_h window around the focus."""
    lines = []
    n_frames = int(tmap.total * FPS) + 1
    last = None
    for n in range(n_frames):
        u = n / FPS
        cx, cy, z = camera_at(kf, tmap.out_to_rec(u))
        W, H = int(out_w * z) // 2 * 2, int(out_h * z) // 2 * 2
        x = min(max(cx / vw * W - out_w / 2, 0), W - out_w)
        y = min(max(cy / vh * H - out_h / 2, 0), H - out_h)
        state = (W, H, round(x, 1), round(y, 1))
        if state == last:
            continue
        last = state
        lines.append(f'{u:.4f} scale@z w {W}, scale@z h {H}, crop@c x {x:.1f}, crop@c y {y:.1f};')
    path.write_text('\n'.join(lines) + '\n')


# --------------------------------------------------------------------------- screen video
def write_concat(path: Path, frames_dir: Path, frames: list, segs: list) -> int:
    """ffconcat list of the stored frames, each shown for the kept part of the interval until the next frame."""
    out, count = ['ffconcat version 1.0'], 0
    last_name = None
    times = [t for t, _ in frames] + [segs[-1][1]]
    for k, (t, name) in enumerate(frames):
        start = 0.0 if k == 0 else t
        end = times[k + 1]
        dur = sum(max(0.0, min(end, b) - max(start, a)) for a, b in segs)
        if dur <= 0.0005:
            continue
        out += [f"file '{frames_dir / name}'", f'duration {dur:.4f}']
        last_name = name
        count += 1
    if last_name is None:
        raise StudioError('No frames were captured.', stage='edit')
    out.append(f"file '{frames_dir / last_name}'")
    path.write_text('\n'.join(out) + '\n')
    return count


def build_screen(rec: dict, work: Path, out: Path, *, out_w: int, out_h: int, max_zoom: float, width_share: float) -> TimeMap:
    segs = kept_segments(rec['duration'], rec['dead'])
    tmap = TimeMap(segs)
    frames_dir = Path(rec['frames_dir'])
    write_concat(work / f"{rec['form']}-concat.txt", frames_dir, rec['frames'], segs)
    vw, vh = rec['viewport']
    kf = camera_keyframes(rec['focus'], rec['steps'], vw, vh, max_zoom=max_zoom, width_share=width_share)
    cam = work / f"{rec['form']}-cam.cmd"
    write_camera_commands(cam, kf, tmap, vw, vh, out_w, out_h)
    vf = (f'fps={FPS},scale@z={out_w}:{out_h}:eval=frame:flags=bicubic,sendcmd=f={cam},'
          f'crop@c={out_w}:{out_h}:0:0:exact=1,format=yuv420p')
    run_ffmpeg(['-f', 'concat', '-safe', '0', '-i', str(work / f"{rec['form']}-concat.txt"), '-vf', vf,
                '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-r', str(FPS), '-an', str(out)])
    return tmap


def compose_phone(screen: Path, canvas: Path, frame: Path, out: Path, pos: tuple, duration: float) -> None:
    graph = (f'[0:v]format=yuv420p[bg];[1:v]format=yuva420p[scr];[bg][scr]overlay={pos[0]}:{pos[1]}:shortest=1[a];'
             '[a][2:v]overlay=0:0:format=auto,format=yuv420p[v]')
    run_ffmpeg(['-loop', '1', '-framerate', str(FPS), '-i', str(canvas), '-i', str(screen), '-loop', '1', '-framerate', str(FPS), '-i', str(frame),
                '-filter_complex', graph, '-map', '[v]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-r', str(FPS),
                '-t', f'{duration:.3f}', str(out)])


# --------------------------------------------------------------------------- final composition
def plan_timeline(chapter_starts_out: list, content_total: float, n_chapters: int) -> dict:
    """Clip list on the final timeline. Returns the clips and, for each chapter, where its content starts in the final video."""
    bounds = [0.0] + chapter_starts_out[1:] + [content_total]
    clips, t = [], 0.0

    def add(kind, dur, **kw):
        nonlocal t
        start = t
        clips.append({'kind': kind, 'dur': dur, 'start': start, **kw})
        t = start + dur - XFADE

    add('intro', INTRO_S)
    for i in range(n_chapters):
        add('card', CHAPTER_S, index=i)
        add('content', bounds[i + 1] - bounds[i], index=i, src_start=bounds[i])
    add('outro', OUTRO_S)
    total = clips[-1]['start'] + clips[-1]['dur']
    return {'clips': clips, 'total': total, 'bounds': bounds}


def compose_final(plan: dict, cards: dict, content: Path, ass: Path | None, audio: Path, out: Path, size: tuple, crf: int = 22) -> None:
    w, h = size
    inputs, filters, labels = [], [], []
    for i, c in enumerate(plan['clips']):
        if c['kind'] == 'content':
            inputs += ['-ss', f"{c['src_start']:.3f}", '-t', f"{c['dur']:.3f}", '-i', str(content)]
            filters.append(f'[{i}:v]setpts=PTS-STARTPTS,fps={FPS},format=yuv420p[c{i}]')
        else:
            png = cards['intro'] if c['kind'] == 'intro' else cards['outro'] if c['kind'] == 'outro' else cards['chapters'][c['index']]
            inputs += ['-loop', '1', '-framerate', str(FPS), '-t', f"{c['dur']:.3f}", '-i', png]
            frames = int(c['dur'] * FPS)
            filters.append(f"[{i}:v]scale={w * 2}:{h * 2},zoompan=z='min(1+0.00045*on,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s={w}x{h}:fps={FPS},"
                           f'format=yuv420p[c{i}]')
        labels.append(f'[c{i}]')
    prev = labels[0]
    for i in range(1, len(labels)):
        offset = plan['clips'][i]['start']
        filters.append(f'{prev}{labels[i]}xfade=transition=fade:duration={XFADE}:offset={offset:.3f}[x{i}]')
        prev = f'[x{i}]'
    tail = prev
    if ass is not None:
        filters.append(f'{prev}ass={ass}[vfin]')
        tail = '[vfin]'
    inputs += ['-i', str(audio)]
    a_idx = len(plan['clips'])
    run_ffmpeg([*inputs, '-filter_complex', ';'.join(filters), '-map', tail, '-map', f'{a_idx}:a',
                '-c:v', 'libx264', '-preset', 'veryfast', '-crf', str(crf), '-pix_fmt', 'yuv420p', '-profile:v', 'high',
                '-r', str(FPS), '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-t', f"{plan['total']:.3f}", str(out)], threads=2)
