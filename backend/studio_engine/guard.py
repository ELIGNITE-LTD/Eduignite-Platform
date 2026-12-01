"""Request guard: the recorder may only ever talk to the demo stack.

Every request the browser makes (page, XHR, image, font, websocket...) is checked.
Anything whose host is not on the allow-list is aborted and the whole job fails.
Production hosts are denied explicitly, even if someone adds them to the allow-list by mistake.
"""
from __future__ import annotations

from urllib.parse import urlsplit

from .errors import GuardViolation

# Never reachable from a recording, whatever the configuration says.
FORBIDDEN_SUFFIXES = ('eduignite.online',)
# Browser-internal URLs that never touch the network.
LOCAL_SCHEMES = ('data', 'blob', 'about', 'chrome', 'chrome-extension', 'devtools')


def host_of(url: str) -> str:
    return (urlsplit(url).hostname or '').lower()


def normalise_allowed(urls_or_hosts) -> frozenset[str]:
    out = set()
    for item in urls_or_hosts:
        item = (item or '').strip().lower()
        if not item:
            continue
        out.add(host_of(item) if '://' in item else item.split(':')[0])
    return frozenset(out)


class RequestGuard:
    def __init__(self, allowed):
        self.allowed = normalise_allowed(allowed)
        bad = [h for h in self.allowed if self._forbidden(h)]
        if bad:
            raise GuardViolation(f'Refusing to start: production host in the allow-list: {bad}')
        if not self.allowed:
            raise GuardViolation('Refusing to start: the guard has no allowed demo hosts.')
        self.violations: list[str] = []

    @staticmethod
    def _forbidden(host: str) -> bool:
        return any(host == s or host.endswith('.' + s) for s in FORBIDDEN_SUFFIXES)

    def is_allowed(self, url: str) -> bool:
        scheme = url.split(':', 1)[0].lower()
        if scheme in LOCAL_SCHEMES:
            return True
        host = host_of(url)
        return bool(host) and not self._forbidden(host) and host in self.allowed

    def check(self, url: str) -> bool:
        """Return True if allowed. A violation is remembered (the job is aborted by ``raise_if_violated``)."""
        if self.is_allowed(url):
            return True
        self.violations.append(url.split('?', 1)[0][:200])
        return False

    def raise_if_violated(self) -> None:
        if self.violations:
            raise GuardViolation(
                'Aborted: the browser tried to reach a host outside the demo stack: '
                + ', '.join(sorted(set(self.violations))[:5])
            )

    async def install(self, context) -> None:
        """Attach to a Playwright (async) context: block and remember every foreign request."""

        async def handler(route):
            if self.check(route.request.url):
                await route.continue_()
            else:
                await route.abort('blockedbyclient')

        await context.route('**/*', handler)
        context.on('websocket', lambda ws: self.check(ws.url))
