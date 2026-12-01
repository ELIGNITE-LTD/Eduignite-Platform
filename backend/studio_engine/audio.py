"""Original, programmatically generated music and sound effects (no copyrighted assets), plus the mix.

Everything here is synthesised from sine waves and noise with numpy, so there is nothing to license.
"""
from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path

import numpy as np

SR = 44100
TARGET_LUFS = -16.0


# --------------------------------------------------------------------------- synthesis
def _env(n, attack, release):
    e = np.ones(n)
    a, r = int(attack * SR), int(release * SR)
    a, r = min(a, n // 2), min(r, n // 2)  # a short last segment must still fit its own fades
    if a:
        e[:a] = np.linspace(0, 1, a) ** 2
    if r:
        e[-r:] *= np.linspace(1, 0, r) ** 2
    return e


def _reverb(x: np.ndarray, seconds=1.8, mix=0.35, seed=3) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = int(seconds * SR)
    ir = rng.standard_normal(n) * np.exp(-np.linspace(0, 6, n))
    ir[0] = 0
    size = 1 << int(np.ceil(np.log2(len(x) + n)))
    wet = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)[:len(x)]
    wet /= (np.max(np.abs(wet)) or 1)
    return (1 - mix) * x + mix * wet * np.max(np.abs(x))


# Am9 - Fmaj7 - Cmaj7 - G6 : calm, open, never resolves hard, loops without a seam
CHORDS = [(110.0, 164.81, 220.0, 261.63, 329.63, 493.88), (87.31, 130.81, 174.61, 220.0, 261.63, 329.63),
          (130.81, 196.0, 261.63, 329.63, 392.0, 493.88), (98.0, 146.83, 196.0, 246.94, 293.66, 392.0)]
PENTATONIC = [440.0, 523.25, 587.33, 659.25, 783.99, 880.0]


def music(seconds: float, seed: int = 11) -> np.ndarray:
    n = int(seconds * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    seg = 14.0
    for i in range(int(np.ceil(seconds / seg))):
        a, b = int(i * seg * SR), min(n, int((i + 1) * seg * SR + 3 * SR))
        tt = t[a:b] - t[a]
        chord = CHORDS[i % len(CHORDS)]
        pad = np.zeros(b - a)
        for k, f in enumerate(chord):
            for det in (-0.4, 0.4):
                pad += np.sin(2 * np.pi * (f + det * (k + 1) * 0.15) * tt + k) / (1 + 0.35 * k)
        pad *= 0.5 + 0.5 * np.sin(2 * np.pi * 0.07 * tt + i)
        out[a:b] += pad * _env(b - a, 3.0, 3.0)
    rng = np.random.default_rng(seed)
    for start in np.arange(2.0, seconds - 2.5, 3.4):       # sparse soft bells
        f = float(rng.choice(PENTATONIC))
        a = int(start * SR)
        ln = int(2.2 * SR)
        tt = np.arange(ln) / SR
        bell = (np.sin(2 * np.pi * f * tt) + 0.3 * np.sin(2 * np.pi * f * 2.01 * tt)) * np.exp(-tt * 2.4)
        out[a:a + ln] += bell[:max(0, min(ln, n - a))] * 0.35
    out = _reverb(out)
    out /= (np.max(np.abs(out)) or 1)
    return (out * 0.8).astype(np.float32)


def sfx_click() -> np.ndarray:
    n = int(0.06 * SR)
    t = np.arange(n) / SR
    rng = np.random.default_rng(1)
    tick = np.sin(2 * np.pi * 1900 * t) * np.exp(-t * 180) + rng.standard_normal(n) * np.exp(-t * 400) * 0.35
    return (tick / np.max(np.abs(tick)) * 0.6).astype(np.float32)


def sfx_whoosh(seconds=0.7) -> np.ndarray:
    n = int(seconds * SR)
    rng = np.random.default_rng(2)
    noise = rng.standard_normal(n)
    # sweep a one-pole low-pass up then down for a soft "air" movement
    cutoff = 0.02 + 0.5 * np.sin(np.linspace(0, np.pi, n)) ** 2
    y = np.zeros(n)
    acc = 0.0
    for i in range(n):
        acc += cutoff[i] * (noise[i] - acc)
        y[i] = acc
    y *= np.sin(np.linspace(0, np.pi, n)) ** 1.5
    return (y / (np.max(np.abs(y)) or 1) * 0.55).astype(np.float32)


def sfx_chime() -> np.ndarray:
    out = np.zeros(int(1.6 * SR))
    for i, f in enumerate((1046.5, 1318.5, 1568.0)):          # C6 E6 G6
        a = int(i * 0.11 * SR)
        tt = np.arange(len(out) - a) / SR
        out[a:] += (np.sin(2 * np.pi * f * tt) + 0.2 * np.sin(2 * np.pi * 2 * f * tt)) * np.exp(-tt * 3.2) * 0.4
    return (out / np.max(np.abs(out)) * 0.6).astype(np.float32)


def place(events, total_seconds: float) -> np.ndarray:
    """events: [(time_seconds, float32 array, gain)] -> mono track of total_seconds."""
    track = np.zeros(int(total_seconds * SR) + SR, np.float32)
    for t, clip, gain in events:
        a = int(t * SR)
        if a < 0 or a >= len(track):
            continue
        b = min(len(track), a + len(clip))
        track[a:b] += clip[:b - a] * gain
    return track[:int(total_seconds * SR)]


def resample_to_sr(samples: np.ndarray, sr: int) -> np.ndarray:
    x = samples.astype(np.float32) / 32768.0
    if sr == SR:
        return x
    n = int(len(x) * SR / sr)
    return np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x).astype(np.float32)


def write_wav_f32(path: Path, x: np.ndarray) -> None:
    import wave
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes())


# --------------------------------------------------------------------------- mix (ffmpeg filter construction)
def voice_chain() -> str:
    """Clean studio voice-over: rumble cut, gentle de-mud, presence, light compression, limiter."""
    return ('highpass=f=85,equalizer=f=250:t=q:w=1.0:g=-1.5,equalizer=f=3200:t=q:w=1.1:g=2.0,'
            'acompressor=threshold=-21dB:ratio=3:attack=8:release=140:makeup=3,alimiter=limit=0.9')


def ducking_filter(music_gain: float = 0.30) -> str:
    """Music under the voice: sidechain compression keyed by the voice, so the pad dips while someone speaks."""
    return (f'[2:a]volume={music_gain}[mraw];'
            '[mraw][vsc]sidechaincompress=threshold=0.015:ratio=9:attack=25:release=450:makeup=1[duck]')


def mix_graph(sfx_gain: float = 0.5) -> str:
    return (f'[0:a]{voice_chain()},asplit=2[v][vsc];'
            f'[1:a]volume={sfx_gain}[sfx];' + ducking_filter() +
            ';[v][sfx][duck]amix=inputs=3:normalize=0:duration=longest,aresample=48000[mix]')


def loudnorm_filter(measured: dict | None = None, target: float = TARGET_LUFS) -> str:
    base = f'loudnorm=I={target}:TP=-1.5:LRA=11'
    if not measured:
        return base + ':print_format=json'
    return (f"{base}:measured_I={measured['input_i']}:measured_TP={measured['input_tp']}:"
            f"measured_LRA={measured['input_lra']}:measured_thresh={measured['input_thresh']}:"
            f"offset={measured['target_offset']}:linear=true:print_format=summary")


def parse_loudnorm_json(stderr: str) -> dict:
    m = re.search(r'\{[^{}]*"input_i"[^{}]*\}', stderr, re.S)
    if not m:
        raise ValueError('loudnorm output not found')
    return json.loads(m.group(0))


def mix_audio(voice_wav: Path, sfx_wav: Path, music_wav: Path, out_wav: Path, ffmpeg='ffmpeg') -> dict:
    """Mix the three stems, then normalise to -16 LUFS in two passes. Returns the final measurement."""
    mixed = out_wav.with_name('mix_raw.wav')
    run = lambda args: subprocess.run([ffmpeg, '-hide_banner', '-nostats', '-y', *args], capture_output=True, text=True, check=True)
    run(['-i', str(voice_wav), '-i', str(sfx_wav), '-i', str(music_wav), '-filter_complex', mix_graph(), '-map', '[mix]', str(mixed)])
    first = run(['-i', str(mixed), '-af', loudnorm_filter(), '-f', 'null', '-'])
    measured = parse_loudnorm_json(first.stderr)
    run(['-i', str(mixed), '-af', loudnorm_filter(measured), '-ar', '48000', str(out_wav)])
    mixed.unlink(missing_ok=True)
    return measured
