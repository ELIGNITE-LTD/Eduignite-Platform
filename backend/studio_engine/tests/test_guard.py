import pytest

from studio_engine.errors import GuardViolation
from studio_engine.guard import RequestGuard

DEMO = ['http://demo-frontend:3000', 'http://demo-backend:5000']


def test_demo_hosts_allowed():
    g = RequestGuard(DEMO)
    assert g.check('http://demo-frontend:3000/dashboard?x=1')
    assert g.check('http://demo-backend:5000/api/v1/auth/login/')
    g.raise_if_violated()


def test_local_schemes_allowed():
    g = RequestGuard(DEMO)
    for url in ('data:image/png;base64,AAAA', 'blob:http://demo-frontend:3000/abc', 'about:blank'):
        assert g.check(url)


@pytest.mark.parametrize('url', [
    'https://eduignite.online/', 'https://api.eduignite.online/api/v1/x', 'https://www.eduignite.online/a',
    'https://fonts.googleapis.com/css', 'http://evil.example/', 'http://demo-frontend.evil.example/', 'http://127.0.0.1:8001/',
])
def test_everything_else_is_blocked_and_aborts_the_job(url):
    g = RequestGuard(DEMO)
    assert not g.check(url)
    with pytest.raises(GuardViolation) as err:
        g.raise_if_violated()
    assert 'outside the demo stack' in str(err.value)


def test_production_host_cannot_be_allow_listed():
    with pytest.raises(GuardViolation):
        RequestGuard(DEMO + ['https://api.eduignite.online'])
    with pytest.raises(GuardViolation):
        RequestGuard(['eduignite.online'])


def test_empty_allow_list_refused():
    with pytest.raises(GuardViolation):
        RequestGuard([])


def test_lookalike_suffix_is_not_production_but_still_not_allowed():
    g = RequestGuard(DEMO)
    assert not g.check('https://noteduignite.online/')
