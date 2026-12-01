"""EduIgnite Studio engine: produces tutorial videos by driving the real app in an isolated demo copy.

The only public entry point is ``run_job``.
"""


def run_job(spec: dict, workdir: str, progress):
    """run_job(spec, workdir, progress) -> {"files": {...}, "duration_seconds": int, "study_notes": relpath}"""
    from .pipeline import run_job as _run
    return _run(spec, workdir, progress)


__all__ = ['run_job']
