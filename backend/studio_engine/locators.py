"""Resolve the small locator spec language of topics into Playwright locators (see topics/base.py)."""
from __future__ import annotations

import re

NTH = re.compile(r'@(\d+)$')


def split_spec(spec: str):
    """-> (in_dialog, kind, body, nth)"""
    in_dialog = spec.startswith('dlg>')
    if in_dialog:
        spec = spec[4:]
    nth = None
    m = NTH.search(spec)
    if m:
        nth = int(m.group(1))
        spec = spec[:m.start()]
    kind, _, body = spec.partition(':')
    return in_dialog, kind, body, nth


def pattern(body: str):
    """'=Add|Ajouter' -> exact alternatives; anything else is a case-insensitive regex."""
    if body.startswith('='):
        body = r'^\s*(?:' + body[1:] + r')\s*$'
    return re.compile(body, re.I)


def locate(page, spec: str):
    in_dialog, kind, body, nth = split_spec(spec)
    scope = page.get_by_role('dialog').last if in_dialog else page
    if kind == 'css':
        loc = scope.locator(body)
    elif kind == 'label':
        loc = scope.get_by_label(pattern(body))
    elif kind == 'ph':
        loc = scope.get_by_placeholder(pattern(body))
    elif kind == 'text':
        loc = scope.get_by_text(pattern(body))
    elif kind == 'role':
        role, _, name = body.partition(':')
        loc = scope.get_by_role(role, name=pattern(name)) if name else scope.get_by_role(role)
    else:
        raise ValueError(f'Unknown locator kind in {spec!r}')
    return loc.nth(nth) if nth is not None else loc.first


def fill_vars(text: str, variables: dict) -> str:
    class Safe(dict):
        def __missing__(self, key):
            raise KeyError(f'variable {key!r} was not captured earlier in the flow')
    return text.format_map(Safe(variables))


def pick(value, language: str):
    """A topic value may be a plain string or a {'en':..,'fr':..} dict."""
    if isinstance(value, dict):
        return value.get(language) or value.get('en')
    return value
