import base64
import binascii
import re

from rest_framework import serializers

from core.email_domains import typo_error

from .models import Order

# The optional proof-of-school document: small, and only types the office can open.
DOCUMENT_MAX_BYTES = 5 * 1024 * 1024
DOCUMENT_TYPES = {
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}
_DATA_URL = re.compile(r'^data:(?P<mime>[\w.+-]+/[\w.+-]+);base64,(?P<payload>[A-Za-z0-9+/=\s]+)$')
SECTIONS_BY_LEVEL = {
    'secondary': {'general', 'technical', 'commercial'},
    'basic': {'nursery', 'primary'},
}


class LinkedSchoolFields(serializers.Serializer):
    """The school created from a request with "Create school account", if any."""

    school_id = serializers.CharField(read_only=True, allow_null=True)
    school_created_name = serializers.SerializerMethodField()
    school_matricule = serializers.SerializerMethodField()

    def _linked(self, obj, annotated, attr):
        if hasattr(obj, annotated):
            return getattr(obj, annotated)
        return getattr(obj.school, attr) if obj.school_id else None

    def get_school_created_name(self, obj):
        return self._linked(obj, 'linked_school_name', 'name')

    def get_school_matricule(self, obj):
        return self._linked(obj, 'linked_school_matricule', 'matricule')


class OrderListSerializer(LinkedSchoolFields, serializers.ModelSerializer):
    processed_by_name = serializers.CharField(source='processed_by.get_full_name', read_only=True)

    class Meta:
        model = Order
        # Everything the founder office reads at a glance. The document itself
        # stays on the detail endpoint so the list never carries megabytes.
        fields = ['id', 'full_name', 'occupation', 'school_name', 'email', 'whatsapp_number', 'status',
                  'region', 'division', 'sub_division', 'town', 'address', 'message', 'principal_name',
                  'education_category', 'school_type', 'subsystem', 'internet_access', 'institution_type',
                  'sections', 'preferred_language', 'document_name',
                  'processed_by_name', 'processed_at', 'created_at',
                  'school_id', 'school_created_name', 'school_matricule']


class OrderDetailSerializer(LinkedSchoolFields, serializers.ModelSerializer):
    processed_by_name = serializers.CharField(source='processed_by.get_full_name', read_only=True)
    referred_by_name = serializers.CharField(source='referred_by.name', read_only=True, default=None)

    class Meta:
        model = Order
        fields = ['id', 'full_name', 'occupation', 'school_name', 'whatsapp_number', 'email',
                  'region', 'division', 'sub_division', 'message', 'principal_name', 'education_category', 'school_type', 'subsystem', 'ownership', 'school_phone', 'address', 'website', 'registration_number', 'year_founded', 'opening_number', 'matriculation_number', 'student_count', 'teacher_count', 'campuses', 'classes_offered', 'current_system', 'fee_collection', 'modules_interest', 'internet_access', 'preferred_language', 'preferred_start', 'status', 'processed_by',
                  'processed_by_name', 'processed_at', 'notes', 'created_at', 'updated_at',
                  'referral_code', 'referred_by_name',
                  'town', 'sections', 'institution_type', 'document_name', 'document_type', 'document_data',
                  'school_id', 'school_created_name', 'school_matricule']


class OrderCreateSerializer(serializers.ModelSerializer):
    """The public request form, which may carry the code of whoever sent them."""

    referral_code = serializers.CharField(
        max_length=12, required=False, allow_blank=True, write_only=True
    )
    # The optional document, sent as a data URL ("data:application/pdf;base64,...").
    document = serializers.CharField(required=False, allow_blank=True, write_only=True)

    class Meta:
        model = Order
        fields = ['full_name', 'occupation', 'school_name', 'whatsapp_number', 'email',
                  'region', 'division', 'sub_division', 'message', 'principal_name', 'education_category', 'school_type', 'subsystem', 'ownership', 'school_phone', 'address', 'website', 'registration_number', 'year_founded', 'opening_number', 'matriculation_number', 'student_count', 'teacher_count', 'campuses', 'classes_offered', 'current_system', 'fee_collection', 'modules_interest', 'internet_access', 'preferred_language', 'preferred_start', 'referral_code',
                  'town', 'sections', 'institution_type', 'document_name', 'document']

    def _one_of(self, value, allowed, label):
        value = (value or '').strip().lower()
        if value and value not in allowed:
            raise serializers.ValidationError(f'{label} must be one of: {", ".join(sorted(allowed))}.')
        return value

    def validate_education_category(self, value):
        return self._one_of(value, {'basic', 'secondary', 'higher'}, 'Education level')

    def validate_subsystem(self, value):
        return self._one_of(value, {'francophone', 'anglophone', 'bilingual'}, 'Subsystem')

    def validate_school_type(self, value):
        return self._one_of(value, {'general', 'technical', 'mixed'}, 'School type')

    def validate_ownership(self, value):
        return self._one_of(value, {'private', 'public', 'mission', 'community'}, 'Ownership')

    def validate_internet_access(self, value):
        return self._one_of(value, {'good', 'unstable', 'none'}, 'Internet access')

    def validate_preferred_language(self, value):
        return self._one_of(value, {'en', 'fr'}, 'Language')

    def validate_year_founded(self, value):
        if value is not None and not (1800 <= value <= 2100):
            raise serializers.ValidationError('Enter a valid year.')
        return value

    def validate_modules_interest(self, value):
        if not isinstance(value, list):
            raise serializers.ValidationError('Send a list of module names.')
        return [str(v)[:40] for v in value][:30]

    def validate_institution_type(self, value):
        return self._one_of(value, {'institute', 'university'}, 'Institution type')

    def validate_sections(self, value):
        if not isinstance(value, list):
            raise serializers.ValidationError('Send a list of sections.')
        allowed = set().union(*SECTIONS_BY_LEVEL.values())
        cleaned = []
        for item in value:
            item = str(item).strip().lower()
            if item not in allowed:
                raise serializers.ValidationError(f'Sections must be among: {", ".join(sorted(allowed))}.')
            if item not in cleaned:
                cleaned.append(item)
        return cleaned

    def validate_document(self, value):
        """Decode the data URL once here so a bad or oversized file is refused before anything is saved."""
        value = (value or '').strip()
        if not value:
            return None
        match = _DATA_URL.match(value)
        if not match:
            raise serializers.ValidationError('Send the document as a base64 data URL.')
        mime = match.group('mime').lower()
        if mime not in DOCUMENT_TYPES:
            raise serializers.ValidationError('The document must be a PDF, an image (JPG, PNG, WEBP) or a Word file.')
        payload = re.sub(r'\s+', '', match.group('payload'))
        # Base64 is 4 characters per 3 bytes, so oversized files are refused before decoding them.
        if len(payload) * 3 // 4 > DOCUMENT_MAX_BYTES + 3:
            raise serializers.ValidationError('The document must be 5 MB or smaller.')
        try:
            raw = base64.b64decode(payload, validate=True)
        except (binascii.Error, ValueError):
            raise serializers.ValidationError('The document could not be read. Choose the file again.')
        if not raw:
            raise serializers.ValidationError('The document is empty.')
        if len(raw) > DOCUMENT_MAX_BYTES:
            raise serializers.ValidationError('The document must be 5 MB or smaller.')
        return {'type': mime, 'data': f'data:{mime};base64,{payload}'}

    def validate_email(self, value):
        # A mistyped address never gets the "request received" email, nor the one when the school is set up.
        typo = typo_error(value, 'fr' if str(self.initial_data.get('preferred_language') or '').lower().startswith('fr') else 'en')
        if typo:
            raise serializers.ValidationError(typo)
        return value

    def validate(self, attrs):
        level = attrs.get('education_category') or ''
        sections = attrs.get('sections') or []
        allowed = SECTIONS_BY_LEVEL.get(level)
        if sections and allowed is not None and not set(sections) <= allowed:
            raise serializers.ValidationError({'sections': f'For this level, sections must be among: {", ".join(sorted(allowed))}.'})
        if attrs.get('institution_type') and level and level != 'higher':
            raise serializers.ValidationError({'institution_type': 'Only higher education schools are institutes or universities.'})
        return attrs

    def create(self, validated_data):
        from apps.users.referrals import resolve_referrer

        code = (validated_data.pop('referral_code', '') or '').strip().upper()
        document = validated_data.pop('document', None)
        if document:
            validated_data['document_type'] = document['type']
            validated_data['document_data'] = document['data']
            validated_data['document_name'] = (validated_data.get('document_name') or 'document')[:255]
        else:
            validated_data['document_name'] = ''
        order = Order(**validated_data)
        order.referral_code = code
        # A code that matches nobody is still worth keeping: the link may be
        # mistyped or belong to an account since removed, and the school in
        # front of us still wants EduIgnite.
        order.referred_by = resolve_referrer(code)
        order.save()
        return order


class OrderProcessSerializer(serializers.ModelSerializer):
    class Meta:
        model = Order
        fields = ['status', 'notes']

    def update(self, instance, validated_data):
        instance.status = validated_data.get('status', instance.status)
        instance.notes = validated_data.get('notes', instance.notes)
        instance.processed_by = self.context['request'].user
        from django.utils import timezone
        instance.processed_at = timezone.now()
        instance.save()
        return instance
