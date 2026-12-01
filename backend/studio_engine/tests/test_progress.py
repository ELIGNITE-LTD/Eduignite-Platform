"""Progress is reported to the Studio app's database, which Django forbids from inside a running event loop."""

import asyncio
import threading

from studio_engine.pipeline import thread_safe_progress


def _loop_running_here() -> bool:
    try:
        asyncio.get_running_loop()
        return True
    except RuntimeError:
        return False


def test_called_directly_when_there_is_no_event_loop():
    seen = []
    thread_safe_progress(lambda p, m: seen.append((p, m, threading.current_thread().name)))(5, 'x')
    assert seen == [(5, 'x', threading.current_thread().name)]


def test_callback_never_runs_inside_the_event_loop():
    seen = []

    def callback(pct, message):
        seen.append((pct, message, _loop_running_here()))

    wrapped = thread_safe_progress(callback)

    async def main():
        wrapped(10, 'inside a loop')
        wrapped(20, 'again')

    asyncio.run(main())
    assert seen == [(10, 'inside a loop', False), (20, 'again', False)]


def test_errors_from_the_callback_still_reach_the_caller():
    def boom(pct, message):
        raise RuntimeError('db down')

    wrapped = thread_safe_progress(boom)

    async def main():
        wrapped(1, 'x')

    try:
        asyncio.run(main())
        raised = False
    except RuntimeError:
        raised = True
    assert raised
