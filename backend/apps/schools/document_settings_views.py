"""Document Settings API (template and colours of every generated document).

Every view works on ``request.user.school`` only. No view accepts a school id,
so a school can never read or change another school's document settings by
editing a request, a URL or a tenant identifier.

* ``GET  /schools/document-settings/``                library (school administrator)
* ``GET  /schools/document-settings/styles/``         effective styles (any member of the school)
* ``PUT  /schools/document-settings/<type>/``         choose template / colours (school administrator)
* ``POST /schools/document-settings/<type>/reset/``   back to the default design (school administrator)
"""
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from . import document_settings as registry

#: Who may change how the school's documents look. Matches Manage Settings.
MANAGER_ROLES = ('SCHOOL_ADMIN',)


def _school(user):
    school = getattr(user, 'school', None)
    if school is None or getattr(school, 'is_drafted', False):
        raise PermissionDenied('Document settings belong to a school account.')
    return school


def _manager_school(user):
    if getattr(user, 'role', None) not in MANAGER_ROLES:
        raise PermissionDenied('Only the school administrator can manage document settings.')
    return _school(user)


class DocumentSettingsLibraryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(registry.library_payload(_manager_school(request.user)))


class DocumentStylesView(APIView):
    """Effective style of every document of the user's own school (read-only)."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        school = getattr(request.user, 'school', None)
        if school is None:
            return Response({'styles': {}})
        return Response({'styles': registry.resolved_styles(school)})


class DocumentSettingDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def put(self, request, document_type):
        school = _manager_school(request.user)
        template = request.data.get('template')
        colors = request.data.get('colors')
        if template is None and colors is None:
            raise ValidationError({'detail': 'Send a template, colours, or both.'})
        try:
            registry.save_setting(
                school, document_type,
                template=str(template) if template is not None else None,
                colors=colors, user=request.user,
            )
        except registry.DocumentSettingsError as exc:
            raise ValidationError(exc.errors)
        return Response(registry.style_for(school, document_type))


class DocumentSettingResetView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, document_type):
        school = _manager_school(request.user)
        try:
            style = registry.reset_setting(school, document_type)
        except registry.DocumentSettingsError as exc:
            raise ValidationError(exc.errors)
        return Response(style, status=status.HTTP_200_OK)
