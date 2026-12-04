"""Registry of tutorial flows. Add a new tutorial = add a module here (see docs/STUDIO.md)."""
from importlib import import_module

from ..errors import StudioError

_MODULES = {
    'secondary-setup-school': 'studio_engine.topics.secondary_setup_school',
    'secondary-teacher-marks': 'studio_engine.topics.teacher_enter_marks',
    'secondary-principal-report-cards': 'studio_engine.topics.principal_report_cards',
}


def known_slugs() -> list:
    from .activities import by_slug
    return sorted(set(_MODULES) | set(by_slug()))


def load_topic(slug: str):
    if slug not in _MODULES:
        from .activities import build, by_slug
        entry = by_slug().get(slug)
        if entry is not None:
            return build(entry)
        raise StudioError(f'Unknown tutorial topic: {slug!r}. Known: {", ".join(known_slugs())}', stage='study')
    return import_module(_MODULES[slug]).TOPIC
