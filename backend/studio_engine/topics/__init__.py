"""Registry of tutorial flows. Add a new tutorial = add a module here (see docs/STUDIO.md)."""
from importlib import import_module

from ..errors import StudioError

_MODULES = {
    'secondary-setup-school': 'studio_engine.topics.secondary_setup_school',
    'commercial-eduignite': 'studio_engine.topics.commercial_eduignite',
}


def known_slugs() -> list:
    return sorted(_MODULES)


def load_topic(slug: str):
    if slug not in _MODULES:
        raise StudioError(f'Unknown tutorial topic: {slug!r}. Known: {", ".join(known_slugs())}', stage='study')
    return import_module(_MODULES[slug]).TOPIC
