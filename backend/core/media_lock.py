"""A lock so only one video is compressed at a time (the server is small and a compression uses a full CPU for minutes)."""

from contextlib import contextmanager

from django.core.cache import cache

TTL = 3 * 3600


@contextmanager
def one_at_a_time(name: str):
    key = f"lock:{name}"
    got = cache.add(key, "1", TTL)
    try:
        yield got
    finally:
        if got:
            cache.delete(key)
