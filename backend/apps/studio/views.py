import mimetypes
import os
import re

from django.contrib.auth import get_user_model
from django.core import signing
from django.http import Http404, HttpResponse, StreamingHttpResponse
from django.utils.http import http_date
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.authentication import BaseAuthentication
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.settings import api_settings
from rest_framework.views import APIView

from . import brief, services
from .models import (
    FORMATS, RUNNING_STATUSES, JobStatus, Language, Kind, Source, StudioSettings, TopicStatus, TutorialTopic,
    VideoJob,
)
from .permissions import CanUseStudio

FOUNDER_ROLES = ('CEO', 'CTO')
PERMS = [IsAuthenticated, CanUseStudio]
#: Waiting + running jobs one account may have at a time.
MAX_ACTIVE_JOBS = 20
MEDIA_KINDS = ('laptop', 'phone', 'thumbnail', 'captions', 'study_notes')
TOKEN_SALT = 'studio-media'
TOKEN_MAX_AGE = 3 * 60 * 60


class TopicSerializer(serializers.ModelSerializer):
    class Meta:
        model = TutorialTopic
        fields = ['id', 'slug', 'level', 'title_en', 'title_fr', 'outline', 'status', 'order']


class JobSerializer(serializers.ModelSerializer):
    topic_slug = serializers.CharField(source='topic.slug', read_only=True)
    title_en = serializers.CharField(source='topic.title_en', read_only=True)
    title_fr = serializers.CharField(source='topic.title_fr', read_only=True)
    requested_by_name = serializers.SerializerMethodField()
    days_left = serializers.SerializerMethodField()
    files = serializers.SerializerMethodField()

    class Meta:
        model = VideoJob
        fields = [
            'id', 'kind', 'topic', 'topic_slug', 'title_en', 'title_fr', 'level', 'language', 'formats', 'status',
            'progress', 'stage', 'source', 'requested_by_name', 'created_at', 'started_at', 'finished_at',
            'expires_at', 'days_left', 'run_now', 'error', 'files', 'sizes', 'duration_seconds', 'compression', 'brief',
        ]

    def get_requested_by_name(self, obj):
        return getattr(obj.requested_by, 'name', '') if obj.requested_by_id else ''

    def get_days_left(self, obj):
        if not obj.expires_at:
            return None
        seconds = (obj.expires_at - timezone.now()).total_seconds()
        return max(0, int(-(-seconds // 86400)))

    def get_files(self, obj):
        return [k for k in MEDIA_KINDS if k in (obj.outputs or {})]


class RequestSerializer(serializers.Serializer):
    topic = serializers.SlugRelatedField(slug_field='slug', queryset=TutorialTopic.objects.all())
    language = serializers.ChoiceField(choices=Language.choices, required=False)
    formats = serializers.ListField(
        child=serializers.ChoiceField(choices=FORMATS), required=False, allow_empty=False)
    run_now = serializers.BooleanField(required=False, default=False)

    def validate_topic(self, topic):
        if topic.status != TopicStatus.READY:
            raise serializers.ValidationError('This topic is not available yet.')
        return topic

    def validate_formats(self, value):
        return [f for f in FORMATS if f in value]


class SettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = StudioSettings
        fields = ['default_language', 'daily_enabled', 'night_start_hour', 'night_end_hour']

    def validate_night_start_hour(self, v):
        if v > 23:
            raise serializers.ValidationError('Hour must be 0 to 23.')
        return v

    validate_night_end_hour = validate_night_start_hour


class TopicListView(APIView):
    permission_classes = PERMS

    def get(self, request):
        return Response(TopicSerializer(TutorialTopic.objects.all(), many=True).data)


class JobListCreateView(APIView):
    permission_classes = PERMS

    def get(self, request):
        jobs = VideoJob.objects.select_related('topic', 'requested_by')
        return Response({'results': JobSerializer(jobs, many=True).data, 'night_window': _window(),
                         'in_window': services.in_night_window()})

    def post(self, request):
        ser = RequestSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        run_now = ser.validated_data.get('run_now', False)
        if run_now and getattr(request.user, 'role', None) not in FOUNDER_ROLES:
            return Response({'detail': 'Only the CEO and CTO can start a video immediately.'},
                            status=status.HTTP_403_FORBIDDEN)
        if VideoJob.objects.filter(status=JobStatus.QUEUED).count() >= MAX_ACTIVE_JOBS:
            return Response({'detail': 'Too many videos are already waiting. Try again tomorrow.'},
                            status=status.HTTP_429_TOO_MANY_REQUESTS)
        topic = ser.validated_data['topic']
        job = VideoJob.objects.create(
            kind=Kind.COMMERCIAL if topic.slug.startswith('commercial-') else Kind.TUTORIAL, topic=topic, level=topic.level,
            language=ser.validated_data.get('language') or StudioSettings.load().default_language,
            formats=ser.validated_data.get('formats') or list(FORMATS),
            source=Source.REQUESTED, requested_by=request.user, run_now=run_now, stage='Starting within 10 minutes' if run_now else 'Waiting for the night window')
        return Response(JobSerializer(job).data, status=status.HTTP_201_CREATED)


class BriefSerializer(serializers.Serializer):
    prompt = serializers.CharField(min_length=8, max_length=2000)
    language = serializers.ChoiceField(choices=['auto', 'en', 'fr', 'both'], required=False, default='auto')
    formats = serializers.ListField(child=serializers.ChoiceField(choices=list(FORMATS)), required=False, allow_empty=True)
    duration_minutes = serializers.FloatField(required=False, allow_null=True, min_value=0.5, max_value=20)
    ui_language = serializers.ChoiceField(choices=['en', 'fr'], required=False, default='en')
    run_now = serializers.BooleanField(required=False, default=False)


def _plan_from(request):
    ser = BriefSerializer(data=request.data)
    ser.is_valid(raise_exception=True)
    d = ser.validated_data
    plan = brief.interpret(d['prompt'], language=d['language'], formats=d.get('formats'),
                           duration_minutes=d.get('duration_minutes'), ui_language=d['ui_language'])
    return plan, d


class BriefSampleView(APIView):
    permission_classes = PERMS

    def get(self, request):
        return Response({'samples': brief.SAMPLE_PROMPTS, 'tips': brief.WRITING_TIPS})


class BriefPreviewView(APIView):
    """Show what the Studio understood and what it will make. Queues nothing."""
    permission_classes = PERMS

    def post(self, request):
        plan, _ = _plan_from(request)
        return Response(plan)


class BriefCreateView(APIView):
    """Queue the videos described by a free-text request (one job per language)."""
    permission_classes = PERMS

    def post(self, request):
        plan, d = _plan_from(request)
        if not plan.get('can_run', True):
            return Response({'detail': 'The Studio cannot record the area you asked for yet.', 'plan': plan},
                            status=status.HTTP_422_UNPROCESSABLE_ENTITY)
        run_now = d.get('run_now', False)
        if run_now and getattr(request.user, 'role', None) not in FOUNDER_ROLES:
            return Response({'detail': 'Only the CEO and CTO can start a video immediately.'}, status=status.HTTP_403_FORBIDDEN)
        if VideoJob.objects.filter(status=JobStatus.QUEUED).count() + len(plan['languages']) * len(plan.get('activity_slugs') or [1]) > MAX_ACTIVE_JOBS:
            return Response({'detail': 'Too many videos are already waiting. Try again tomorrow.'},
                            status=status.HTTP_429_TOO_MANY_REQUESTS)
        slugs = plan.get('activity_slugs') or [plan['topic_slug']]
        topics = list(TutorialTopic.objects.filter(slug__in=slugs, status=TopicStatus.READY))
        if len(topics) != len(slugs):
            return Response({'detail': 'The matching tutorial is not in the catalogue yet.'}, status=status.HTTP_404_NOT_FOUND)
        topics.sort(key=lambda t: slugs.index(t.slug))
        stored = {k: plan[k] for k in ('prompt', 'kind', 'chapters', 'target_seconds', 'estimate_seconds', 'understood', 'warnings')}
        if plan.get('activity_slugs'):
            stored['chapters'] = []          # an activity tour always runs whole
        jobs = [VideoJob.objects.create(
            kind=Kind.COMMERCIAL if plan['kind'] == 'commercial' else Kind.TUTORIAL, topic=topic, level=topic.level, language=lang,
            formats=plan['formats'], source=Source.REQUESTED, requested_by=request.user, run_now=run_now, brief=stored,
            stage='Starting within 10 minutes' if run_now else 'Waiting for the night window')
            for topic in topics for lang in plan['languages']]
        return Response({'plan': plan, 'jobs': JobSerializer(jobs, many=True).data}, status=status.HTTP_201_CREATED)


def _window():
    cfg = StudioSettings.load()
    return {'start_hour_utc': cfg.night_start_hour, 'end_hour_utc': cfg.night_end_hour}


def _job_or_404(pk):
    try:
        return VideoJob.objects.select_related('topic', 'requested_by').get(pk=pk)
    except VideoJob.DoesNotExist:
        raise Http404


class JobDetailView(APIView):
    permission_classes = PERMS

    def get(self, request, pk):
        return Response(JobSerializer(_job_or_404(pk)).data)

    def delete(self, request, pk):
        job = _job_or_404(pk)
        if job.status in RUNNING_STATUSES:
            return Response({'detail': 'A video that is being produced cannot be deleted.'},
                            status=status.HTTP_409_CONFLICT)
        services.remove_job_files(job.id)
        job.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class JobCancelView(APIView):
    permission_classes = PERMS

    def post(self, request, pk):
        job = _job_or_404(pk)
        # Atomic compare-and-set so a job the runner just picked cannot be cancelled underneath it.
        changed = VideoJob.objects.filter(pk=job.pk, status=JobStatus.QUEUED).update(status=JobStatus.CANCELLED)
        if not changed:
            return Response({'detail': 'Only a waiting video can be cancelled.'}, status=status.HTTP_409_CONFLICT)
        job.refresh_from_db()
        job.set_finished(timezone.now())
        job.save(update_fields=['finished_at', 'expires_at'])
        return Response(JobSerializer(job).data)


class SettingsView(APIView):
    permission_classes = PERMS

    def get(self, request):
        return Response(SettingsSerializer(StudioSettings.load()).data)

    def patch(self, request):
        ser = SettingsSerializer(StudioSettings.load(), data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(ser.data)


# ---------------------------------------------------------------------------
# Files: never under the public /media/ path. A video element cannot send an Authorization header, so the page
# asks for a short-lived signed token (issued only to a permitted user) and puts it in the URL. The token is
# checked again against the module on every request.
# ---------------------------------------------------------------------------

class SignedTokenAuthentication(BaseAuthentication):
    def authenticate(self, request):
        token = request.query_params.get('t')
        if not token:
            return None
        try:
            user_id = signing.loads(token, salt=TOKEN_SALT, max_age=TOKEN_MAX_AGE)['u']
            user = get_user_model().objects.get(pk=user_id, is_active=True)
        except (signing.BadSignature, KeyError, get_user_model().DoesNotExist):
            return None
        return (user, None)


def _file_authenticators():
    return [auth() for auth in api_settings.DEFAULT_AUTHENTICATION_CLASSES] + [SignedTokenAuthentication()]


class MediaTokenView(APIView):
    permission_classes = PERMS

    def post(self, request, pk):
        _job_or_404(pk)
        return Response({'token': signing.dumps({'u': str(request.user.pk)}, salt=TOKEN_SALT),
                         'expires_in': TOKEN_MAX_AGE})


_RANGE = re.compile(r'^bytes=(\d*)-(\d*)$')


def _iter_file(path, start, length, chunk=1024 * 256):
    with open(path, 'rb') as fh:
        fh.seek(start)
        remaining = length
        while remaining > 0:
            data = fh.read(min(chunk, remaining))
            if not data:
                break
            remaining -= len(data)
            yield data


class JobFileView(APIView):
    """Streams (inline, Range supported) or downloads (attachment) one output of a job."""

    permission_classes = PERMS
    attachment = False

    def get_authenticators(self):
        return _file_authenticators()

    def get(self, request, pk, kind):
        job = _job_or_404(pk)
        rel = (job.outputs or {}).get(kind) if kind in MEDIA_KINDS else None
        if job.status != JobStatus.READY or not rel:
            raise Http404
        root = services.job_dir(job.id).resolve()
        path = (root / rel).resolve()
        if root not in path.parents or not path.is_file():
            raise Http404
        size = path.stat().st_size
        ctype = mimetypes.guess_type(path.name)[0] or 'application/octet-stream'
        start, end = 0, size - 1
        partial = False
        header = request.headers.get('Range')
        if header:
            m = _RANGE.match(header.strip())
            if not m or (m.group(1) == '' and m.group(2) == ''):
                return self._unsatisfiable(size)
            if m.group(1) == '':  # suffix: the last N bytes
                start = max(0, size - int(m.group(2)))
            else:
                start = int(m.group(1))
                if m.group(2):
                    end = min(end, int(m.group(2)))
            if start >= size or start > end:
                return self._unsatisfiable(size)
            partial = True
        length = end - start + 1
        resp = StreamingHttpResponse(_iter_file(path, start, length), status=206 if partial else 200,
                                     content_type=ctype)
        resp['Content-Length'] = str(length)
        resp['Accept-Ranges'] = 'bytes'
        # The address carries a short-lived signed token, so a private cache entry is safe and lets a seek or a retry reuse the bytes.
        resp['Cache-Control'] = 'private, max-age=600'
        resp['Last-Modified'] = http_date(path.stat().st_mtime)
        resp['X-Accel-Buffering'] = 'no'
        if partial:
            resp['Content-Range'] = f'bytes {start}-{end}/{size}'
        name = f'{job.topic.slug}-{job.language}-{kind}{os.path.splitext(path.name)[1]}'
        resp['Content-Disposition'] = f'{"attachment" if self.attachment else "inline"}; filename="{name}"'
        return resp

    @staticmethod
    def _unsatisfiable(size):
        resp = HttpResponse(status=416)
        resp['Content-Range'] = f'bytes */{size}'
        return resp


class JobCompressView(APIView):
    """POST {kinds?: ['laptop','phone']}: make this job's videos much lighter, in the background. Finished videos are
    lightened automatically; this is for the ones made before that, and for trying again."""

    permission_classes = PERMS

    def post(self, request, pk):
        from .tasks import compress_job_task

        job = _job_or_404(pk)
        if job.status != JobStatus.READY:
            return Response({'detail': 'Only a finished video can be compressed.'}, status=status.HTTP_400_BAD_REQUEST)
        kinds = [k for k in (request.data.get('kinds') or services.VIDEO_KINDS) if k in services.VIDEO_KINDS]
        if not any((job.outputs or {}).get(k) for k in kinds):
            return Response({'detail': 'This job has no video to compress.'}, status=status.HTTP_400_BAD_REQUEST)
        # A failed or skipped video is tried again; one that is running or done is left alone.
        compression = dict(job.compression or {})
        for k in kinds:
            if compression.get(k, {}).get('state') in ('failed', 'skipped'):
                compression.pop(k)
        compression.update({k: {'state': 'waiting'} for k in kinds if k not in compression and (job.outputs or {}).get(k)})
        job.compression = compression
        job.save(update_fields=['compression'])
        compress_job_task.delay(str(job.id), kinds)
        return Response(JobSerializer(job).data, status=status.HTTP_202_ACCEPTED)


class JobDownloadView(JobFileView):
    attachment = True
