"""Declarative description of a tutorial flow.

A Topic is data, not code: chapters, and in each chapter steps made of small operations.
The same description drives the study dry run, the narration and both recordings, so what is
said, what is verified and what is shown can never drift apart.

Locator specs (strings, resolved in the page, language aware):

    css:#division                 CSS selector
    label:Full name|Nom complet   label text, alternatives separated by |  (case-insensitive substring)
    ph:e.g. GBHS                  placeholder text (the English original is also matched)
    text:Mark as Contacted        visible text
    role:button:Next step         ARIA role + accessible name
    prefix  dlg>  restricts the search to the open dialog,   =  before a text makes it an exact match
"""
from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class Step:
    id: str
    chapter: str
    ops: list
    narration: dict            # language -> template narration (may use {vars})
    why: dict = field(default_factory=dict)   # language -> the reason behind the step (kept for the script stage)
    notes: dict = field(default_factory=dict)  # study notes: meaning of fields, validation, pitfalls
    zoom: bool = True


@dataclass
class Chapter:
    id: str
    title: dict
    summary: dict


@dataclass
class Topic:
    slug: str
    title: dict
    chapters: list
    steps: list
    sources: list          # repository files the STUDY stage must read (relative to the repo root)
    initial_vars: dict = field(default_factory=dict)
    result_description: dict = field(default_factory=dict)
    first_url: str = '/'
    style: str = 'tutorial'          # 'commercial': short, punchy, problem -> solution cards, call to action
    cta: dict = field(default_factory=dict)   # commercial closing card: language -> (headline, sub line)

    def steps_of(self, chapter_id: str):
        return [s for s in self.steps if s.chapter == chapter_id]

    def chapter(self, chapter_id: str) -> Chapter:
        return next(c for c in self.chapters if c.id == chapter_id)
