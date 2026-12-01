"""VOICE stage: local, free, natural speech with Piper (voices from huggingface.co/rhasspy/piper-voices).

One audio clip per step, made of its sentences; exact sentence times and estimated word times feed the captions
and the recorder (each on-screen action waits for the sentence that describes it).
"""
from __future__ import annotations

import hashlib
import re
import urllib.request
import wave
from pathlib import Path

import numpy as np

from .errors import StudioError
from .script import split_sentences

HF = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/{path}?download=true'
VOICE_PATHS = {
    'en_US-lessac-high': 'en/en_US/lessac/high/en_US-lessac-high',
    'en_GB-cori-high': 'en/en_GB/cori/high/en_GB-cori-high',
    'en_GB-alba-medium': 'en/en_GB/alba/medium/en_GB-alba-medium',
    'fr_FR-siwis-medium': 'fr/fr_FR/siwis/medium/fr_FR-siwis-medium',
    'fr_FR-upmc-medium': 'fr/fr_FR/upmc/medium/fr_FR-upmc-medium',
}
SENTENCE_GAP = 0.32
LEAD = 0.12
PACE = 1.06   # >1 is slower; a tutorial reads a little slower than a podcast


def ensure_model(name: str, models_dir: Path) -> Path:
    models_dir.mkdir(parents=True, exist_ok=True)
    onnx = models_dir / f'{name}.onnx'
    for ext in ('.onnx', '.onnx.json'):
        target = models_dir / f'{name}{ext}'
        if target.exists() and target.stat().st_size > 1000:
            continue
        if name not in VOICE_PATHS:
            raise StudioError(f'Unknown voice {name!r}', stage='voice')
        tmp = target.with_suffix(target.suffix + '.part')
        try:
            urllib.request.urlretrieve(HF.format(path=VOICE_PATHS[name] + ext), tmp)
        except Exception as exc:
            raise StudioError(f'Could not download the voice {name}: {exc}', stage='voice') from exc
        tmp.rename(target)
    return onnx


def trim_silence(a: np.ndarray, sr: int, thresh: int = 250) -> np.ndarray:
    idx = np.flatnonzero(np.abs(a) > thresh)
    if idx.size == 0:
        return a
    pad = int(0.03 * sr)
    return a[max(0, idx[0] - pad): idx[-1] + pad]


def word_times(sentence: str, start: float, end: float) -> list:
    words = sentence.split()
    if not words:
        return []
    weights = []
    for w in words:
        wt = len(re.sub(r'\W', '', w)) + 1.5
        if w.endswith((',', ';', ':')):
            wt += 3
        if w.endswith(('.', '!', '?', '…')):
            wt += 4
        weights.append(wt)
    total = sum(weights)
    out, t = [], start
    for w, wt in zip(words, weights):
        d = (end - start) * wt / total
        out.append((w, round(t, 3), round(t + d, 3)))
        t += d
    return out


class Narrator:
    def __init__(self, voice_name: str, models_dir: Path):
        from piper import PiperVoice, SynthesisConfig
        self.name = voice_name
        self.model = ensure_model(voice_name, models_dir)
        self.voice = PiperVoice.load(str(self.model))
        self.sr = self.voice.config.sample_rate
        self.cfg = SynthesisConfig(length_scale=PACE)
        self.cache = models_dir / 'cache'
        self.cache.mkdir(exist_ok=True)

    def _speak(self, sentence: str) -> np.ndarray:
        key = hashlib.sha1(f'{self.name}|{PACE}|{sentence}'.encode()).hexdigest()
        path = self.cache / f'{key}.npy'
        if path.exists():
            return np.load(path)
        chunks = [np.frombuffer(c.audio_int16_bytes, dtype=np.int16) for c in self.voice.synthesize(sentence, syn_config=self.cfg)]
        audio = trim_silence(np.concatenate(chunks), self.sr) if chunks else np.zeros(0, np.int16)
        np.save(path, audio)
        return audio

    def narrate(self, text: str) -> dict:
        """-> {'samples', 'sr', 'duration', 'sentences': [{'text','start','end','words':[(w,s,e)]}]}"""
        parts, sentences, t = [np.zeros(int(LEAD * self.sr), np.int16)], [], LEAD
        for sent in split_sentences(text):
            audio = self._speak(sent)
            dur = len(audio) / self.sr
            sentences.append({'text': sent, 'start': round(t, 3), 'end': round(t + dur, 3), 'words': word_times(sent, t, t + dur)})
            gap = SENTENCE_GAP + (0.25 if sent.endswith(':') else 0)
            parts += [audio, np.zeros(int(gap * self.sr), np.int16)]
            t += dur + gap
        samples = np.concatenate(parts)
        return {'samples': samples, 'sr': self.sr, 'duration': len(samples) / self.sr, 'sentences': sentences}


def write_wav(path: Path, samples: np.ndarray, sr: int) -> None:
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(samples.astype(np.int16).tobytes())
