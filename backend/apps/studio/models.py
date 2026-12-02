"""Studio: tutorial videos produced overnight by the video engine.

``TutorialTopic`` is the catalogue (extend it by adding rows). ``VideoJob`` is one video to produce or already
produced; its files live under ``settings.STUDIO_ROOT/<job id>/`` (outside MEDIA_ROOT) and are only ever served through the
permission-checked endpoints in ``views``. ``StudioSettings`` is a singleton.
"""

import datetime
import uuid

from django.conf import settings
from django.db import models

RETENTION_DAYS = 7


class Level(models.TextChoices):
    NURSERY = 'nursery', 'Nursery'
    PRIMARY = 'primary', 'Primary'
    SECONDARY = 'secondary', 'Secondary'
    HIGHER = 'higher', 'Higher education'


class Language(models.TextChoices):
    EN = 'en', 'English'
    FR = 'fr', 'French'


class TopicStatus(models.TextChoices):
    PLANNED = 'planned', 'Planned'
    READY = 'ready', 'Ready'


class Kind(models.TextChoices):
    TUTORIAL = 'tutorial', 'Tutorial'
    COMMERCIAL = 'commercial', 'Commercial'


class JobStatus(models.TextChoices):
    QUEUED = 'queued', 'Queued'
    STUDYING = 'studying', 'Studying'
    RECORDING = 'recording', 'Recording'
    EDITING = 'editing', 'Editing'
    READY = 'ready', 'Ready'
    FAILED = 'failed', 'Failed'
    CANCELLED = 'cancelled', 'Cancelled'


RUNNING_STATUSES = (JobStatus.STUDYING, JobStatus.RECORDING, JobStatus.EDITING)
FINISHED_STATUSES = (JobStatus.READY, JobStatus.FAILED, JobStatus.CANCELLED)

FORMATS = ('laptop', 'phone')


class Source(models.TextChoices):
    AUTO = 'auto', 'Automatic'
    REQUESTED = 'requested', 'Requested'


class TutorialTopic(models.Model):
    slug = models.SlugField(max_length=80, unique=True)
    level = models.CharField(max_length=12, choices=Level.choices)
    title_en = models.CharField(max_length=200)
    title_fr = models.CharField(max_length=200)
    outline = models.TextField(blank=True)
    status = models.CharField(max_length=10, choices=TopicStatus.choices, default=TopicStatus.PLANNED)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ['order', 'slug']

    def __str__(self):
        return self.title_en

    def title(self, language):
        return self.title_fr if language == Language.FR else self.title_en


class VideoJob(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    kind = models.CharField(max_length=12, choices=Kind.choices, default=Kind.TUTORIAL)
    topic = models.ForeignKey(TutorialTopic, on_delete=models.PROTECT, related_name='jobs')
    level = models.CharField(max_length=12, choices=Level.choices)
    language = models.CharField(max_length=2, choices=Language.choices, default=Language.EN)
    formats = models.JSONField(default=list)
    status = models.CharField(max_length=12, choices=JobStatus.choices, default=JobStatus.QUEUED, db_index=True)
    progress = models.PositiveSmallIntegerField(default=0)
    stage = models.CharField(max_length=200, blank=True)
    source = models.CharField(max_length=12, choices=Source.choices, default=Source.REQUESTED)
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    created_at = models.DateTimeField(auto_now_add=True)
    started_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True, db_index=True)
    #: One-time daytime override (founders only): eligible for the runner outside the night window.
    run_now = models.BooleanField(default=False)
    error = models.TextField(blank=True)
    #: kind -> path relative to the job folder: laptop, phone, thumbnail, captions, study_notes.
    outputs = models.JSONField(default=dict, blank=True)
    #: kind -> size in bytes.
    sizes = models.JSONField(default=dict, blank=True)
    duration_seconds = models.PositiveIntegerField(null=True, blank=True)
    #: kind -> {"state": "waiting|running|done|skipped|failed", "before": bytes, "after": bytes, "note": str} for the compress button.
    compression = models.JSONField(default=dict, blank=True)
    #: The founders' free-text request and what the Studio understood from it ({"prompt", "chapters", "target_seconds", ...}).
    brief = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.topic_id}/{self.language} {self.status}'

    def set_finished(self, now):
        self.finished_at = now
        self.expires_at = now + datetime.timedelta(days=RETENTION_DAYS)


class StudioSettings(models.Model):
    """Singleton (pk=1)."""

    default_language = models.CharField(max_length=2, choices=Language.choices, default=Language.EN)
    daily_enabled = models.BooleanField(default=True)
    #: Night window in UTC hours. 22 to 4 is 23:00 to 05:00 in Cameroon (UTC+1).
    night_start_hour = models.PositiveSmallIntegerField(default=22)
    night_end_hour = models.PositiveSmallIntegerField(default=4)

    class Meta:
        verbose_name_plural = 'Studio settings'

    @classmethod
    def load(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj
