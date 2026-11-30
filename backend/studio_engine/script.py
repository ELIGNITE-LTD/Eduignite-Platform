"""SCRIPT stage: narration for every step, from the study notes.

Always works offline with the written templates of the topic. If GEMINI_API_KEY or GROQ_API_KEY is set,
an LLM may polish the wording; every polished line is validated and silently falls back to the template.
"""
from __future__ import annotations

import json
import os
import re
import urllib.request

from .errors import StudioError
from .locators import pick

MAX_SECONDS = 20 * 60
WORDS_PER_SECOND = 2.45          # Piper at default pace, including pauses between sentences
SENTENCE_SPLIT = re.compile(r'(?<=[.!?…])\s+(?=[A-ZÀ-ÖØ-Þ0-9«"])')


def split_sentences(text: str) -> list:
    return [s.strip() for s in SENTENCE_SPLIT.split(' '.join(text.split())) if s.strip()]


def word_count(text: str) -> int:
    return len(re.findall(r"\w[\w'’-]*", text))


def estimate_seconds(text: str) -> float:
    return word_count(text) / WORDS_PER_SECOND + 0.3 * len(split_sentences(text))


def template_script(topic, language: str) -> dict:
    chapters = []
    for ch in topic.chapters:
        steps = [{'id': s.id, 'text': pick(s.narration, language)} for s in topic.steps_of(ch.id)]
        if steps:
            chapters.append({'id': ch.id, 'title': pick(ch.title, language), 'summary': pick(ch.summary, language), 'steps': steps})
    return finalise({'language': language, 'source': 'template', 'chapters': chapters,
                     'title': pick(topic.title, language)})


def finalise(script: dict) -> dict:
    words = sum(word_count(s['text']) for c in script['chapters'] for s in c['steps'])
    seconds = sum(estimate_seconds(s['text']) for c in script['chapters'] for s in c['steps'])
    script['words'] = words
    script['estimated_narration_seconds'] = round(seconds)
    if seconds > MAX_SECONDS:
        raise StudioError(
            f'The narration alone would last about {seconds / 60:.0f} minutes; the maximum is 20. '
            'Split this tutorial into two topics.', stage='script')
    return script


# --------------------------------------------------------------------------- optional LLM polish
def _llm_available():
    if os.environ.get('GEMINI_API_KEY'):
        return 'gemini'
    if os.environ.get('GROQ_API_KEY'):
        return 'groq'
    return None


def _ask_llm(provider: str, prompt: str) -> str:
    if provider == 'gemini':
        model = os.environ.get('GEMINI_MODEL', 'gemini-2.5-flash')
        url = f'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent'
        body = {'contents': [{'parts': [{'text': prompt}]}], 'generationConfig': {'responseMimeType': 'application/json', 'temperature': 0.4}}
        req = urllib.request.Request(url, json.dumps(body).encode(), {'Content-Type': 'application/json', 'x-goog-api-key': os.environ['GEMINI_API_KEY']})
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.load(r)['candidates'][0]['content']['parts'][0]['text']
    body = {'model': os.environ.get('GROQ_MODEL', 'llama-3.3-70b-versatile'), 'temperature': 0.4,
            'response_format': {'type': 'json_object'}, 'messages': [{'role': 'user', 'content': prompt}]}
    req = urllib.request.Request('https://api.groq.com/openai/v1/chat/completions', json.dumps(body).encode(),
                                 {'Content-Type': 'application/json', 'Authorization': 'Bearer ' + os.environ['GROQ_API_KEY']})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)['choices'][0]['message']['content']


def polish_with_llm(script: dict, notes: dict, language: str) -> dict:
    provider = _llm_available()
    if not provider:
        return script
    lang_name = 'French' if language == 'fr' else 'English'
    lines = {s['id']: s['text'] for c in script['chapters'] for s in c['steps']}
    prompt = (
        f'You write the voice-over of a software tutorial video in {lang_name}. Rewrite each line so it sounds natural when spoken: '
        'short sentences, friendly, explains why as well as how. Keep every fact, every button name and every number. '
        'Keep roughly the same length. Do not add steps. Return ONLY a JSON object mapping each id to its new text.\n'
        f'Context (study notes): {json.dumps(notes.get("field_meanings", {}), ensure_ascii=False)[:2500]}\n'
        f'Lines: {json.dumps(lines, ensure_ascii=False)}')
    try:
        data = json.loads(_ask_llm(provider, prompt))
    except Exception:
        return script
    changed = 0
    for c in script['chapters']:
        for s in c['steps']:
            new = data.get(s['id']) if isinstance(data, dict) else None
            if isinstance(new, str) and 0.7 <= word_count(new) / max(1, word_count(s['text'])) <= 1.4 and '\n' not in new.strip():
                s['text'] = ' '.join(new.split())
                changed += 1
    script['source'] = f'{provider}+template' if changed else 'template'
    return finalise(script)


def build_script(topic, notes: dict, language: str) -> dict:
    return polish_with_llm(template_script(topic, language), notes, language)
