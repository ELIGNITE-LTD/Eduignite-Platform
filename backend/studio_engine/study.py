"""STUDY stage: read the code for the topic, then walk the whole flow in the demo app without recording.

Output: study_notes.json. If the dry run cannot complete every step, the job fails here with a clear
message and nothing is recorded.
"""
from __future__ import annotations

import ast
import json
import re
import time
from pathlib import Path

from .browser import open_session
from .config import Config
from .errors import GuardViolation, StudioError, StudyFailed
from .locators import pick

LABEL_RE = re.compile(r'<(?:Label|label|FormLabel|CardTitle|DialogTitle)[^>]*>\s*([^<{][^<]{2,80}?)\s*(?:<|\{)')
PLACEHOLDER_RE = re.compile(r'placeholder=[{"\']+([^"\'}]{3,90})')
TOAST_RE = re.compile(r'title:\s*["\']([^"\']{4,80})["\']')
ROUTE_RE = re.compile(r'["\'`](/(?:dashboard|login|welcome|school-account-request)[a-z0-9/_\-?=&]*)["\'`]')
BUTTON_RE = re.compile(r'<Button[^>]*>\s*(?:<[^>]+/>\s*)?([A-Z][^<{]{2,50}?)\s*<')


def read_frontend(path: Path) -> dict:
    text = path.read_text(encoding='utf-8', errors='replace')

    def uniq(rx):
        seen, out = set(), []
        for m in rx.findall(text):
            m = ' '.join(m.split())
            if m not in seen:
                seen.add(m)
                out.append(m)
        return out[:40]

    return {
        'kind': 'frontend', 'lines': text.count('\n') + 1, 'labels': uniq(LABEL_RE), 'placeholders': uniq(PLACEHOLDER_RE),
        'buttons': uniq(BUTTON_RE), 'toasts': uniq(TOAST_RE), 'routes': uniq(ROUTE_RE),
        'required_markers': len(re.findall(r'required', text)),
    }


def read_serializers(path: Path) -> dict:
    tree = ast.parse(path.read_text(encoding='utf-8', errors='replace'))
    classes = {}
    for node in tree.body:
        if not isinstance(node, ast.ClassDef):
            continue
        fields, validators, meta_fields = {}, [], None
        for item in node.body:
            if isinstance(item, ast.Assign) and isinstance(item.value, ast.Call):
                kws = {k.arg: ast.unparse(k.value) for k in item.value.keywords if k.arg}
                keep = {k: v for k, v in kws.items() if k in ('required', 'max_length', 'min_length', 'allow_blank', 'validators')}
                for tgt in item.targets:
                    if isinstance(tgt, ast.Name):
                        fields[tgt.id] = {'type': ast.unparse(item.value.func).split('.')[-1], **keep}
            elif isinstance(item, ast.FunctionDef) and item.name.startswith(('validate', 'create')):
                msgs = [ast.unparse(n.args[0])[:120] for n in ast.walk(item)
                        if isinstance(n, ast.Call) and getattr(n.func, 'attr', '') == 'ValidationError' and n.args]
                validators.append({'name': item.name, 'messages': msgs[:4]})
            elif isinstance(item, ast.ClassDef) and item.name == 'Meta':
                for sub in item.body:
                    if isinstance(sub, ast.Assign) and any(getattr(t, 'id', '') == 'fields' for t in sub.targets):
                        meta_fields = ast.unparse(sub.value)[:300]
        if fields or validators or meta_fields:
            classes[node.name] = {'fields': fields, 'validators': validators, 'meta_fields': meta_fields}
    return {'kind': 'serializers', 'classes': classes}


def read_sources(cfg: Config, topic) -> dict:
    out = {}
    for rel in topic.sources:
        path = cfg.repo_root / rel
        if not path.exists():
            out[rel] = {'kind': 'missing'}
            continue
        if path.suffix in ('.tsx', '.ts'):
            out[rel] = read_frontend(path)
        elif path.suffix == '.py':
            try:
                out[rel] = read_serializers(path)
            except SyntaxError as exc:
                out[rel] = {'kind': 'unreadable', 'error': str(exc)}
    return out


async def dry_run(cfg: Config, topic, language: str, workdir: Path, progress, form: str = 'laptop') -> dict:
    """Walk every step quickly (no recording). Raises StudyFailed naming the step."""
    steps_report = []
    async with open_session(cfg, language=language, form=form, human=False) as (driver, page, guard):
        n = len(topic.steps)
        for i, step in enumerate(topic.steps):
            t0 = time.monotonic()
            try:
                for op in step.ops:
                    await driver.run(op)
                    guard.raise_if_violated()
            except GuardViolation:
                raise
            except Exception as exc:
                shot = workdir / 'study' / f'failed-{step.id}.png'
                shot.parent.mkdir(parents=True, exist_ok=True)
                try:
                    await page.screenshot(path=str(shot))
                except Exception:
                    pass
                raise StudyFailed(
                    f'Dry run ({form}) failed at step {i + 1}/{n} "{step.id}" ({pick(topic.chapter(step.chapter).title, language)}): '
                    f'{str(exc).splitlines()[0][:300]}. Nothing was recorded.') from exc
            title = ''
            try:
                heads = await page.locator('h1, [role=dialog] h2, h2').all_inner_texts()
                title = next((h.strip() for h in heads if h.strip()), '')
            except Exception:
                pass
            steps_report.append({
                'id': step.id, 'chapter': step.chapter, 'url_path': re.sub(r'^https?://[^/]+', '', page.url),
                'heading_after': title[:90], 'seconds': round(time.monotonic() - t0, 2),
                'ops': [o['op'] for o in step.ops],
            })
            progress(8 + int(14 * (i + 1) / n), f'Dry run {i + 1}/{n}: {step.id}')
        problems = list(getattr(driver, 'problems', []))
        captured = {k: re.sub(r'[0-9]', '9', v) for k, v in driver.vars.items() if k != 'demo_password'}
    return {'steps': steps_report, 'server_problems': problems[:20], 'captured_shapes': captured, 'form': form}


def build_notes(topic, language: str, sources: dict, dry: dict) -> dict:
    steps = []
    by_id = {s['id']: s for s in dry['steps']}
    for st in topic.steps:
        steps.append({
            'id': st.id,
            'chapter': st.chapter,
            'chapter_title': pick(topic.chapter(st.chapter).title, language),
            'operations': [{k: (pick(v, language) if k in ('sel', 'text', 'option', 'path') else v)
                            for k, v in op.items() if k != 'password'} for op in st.ops],
            'what_is_said': pick(st.narration, language),
            'why': pick(st.why, language) if st.why else '',
            'notes': st.notes,
            'dry_run': by_id.get(st.id, {}),
        })
    pitfalls = [f"{st.id}: {st.notes['pitfall']}" for st in topic.steps if 'pitfall' in st.notes]
    return {
        'topic': topic.slug, 'language': language, 'title': pick(topic.title, language),
        'screens': sorted({d['url_path'] for d in dry['steps']}),
        'steps': steps,
        'sources_read': sources,
        'validation_rules': {st.id: st.notes['validation'] for st in topic.steps if 'validation' in st.notes},
        'field_meanings': {st.id: st.notes['fields'] for st in topic.steps if 'fields' in st.notes},
        'timings_seconds': {d['id']: d['seconds'] for d in dry['steps']},
        'pitfalls': pitfalls,
        'server_problems_seen': dry['server_problems'],
        'final_result': pick(topic.result_description, language),
        'dry_run_completed_all_steps': True,
    }


def write_notes(notes: dict, workdir: Path) -> str:
    path = workdir / 'study_notes.json'
    path.write_text(json.dumps(notes, ensure_ascii=False, indent=2), encoding='utf-8')
    return path.name
