"""Errors the pipeline raises on purpose. The message is what the Studio tab shows."""


class StudioError(Exception):
    """A job failed for a clear, explainable reason."""

    stage = 'unknown'

    def __init__(self, message: str, *, stage: str | None = None):
        super().__init__(message)
        if stage:
            self.stage = stage


class GuardViolation(StudioError):
    """A browser request went somewhere that is not the demo stack. The job is aborted."""

    stage = 'guard'


class StudyFailed(StudioError):
    """The dry run could not walk every step. Nothing is recorded."""

    stage = 'study'


class RecordFailed(StudioError):
    stage = 'record'


class ResourceError(StudioError):
    stage = 'resources'
