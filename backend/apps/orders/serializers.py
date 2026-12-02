from rest_framework import serializers
from .models import Order


class OrderListSerializer(serializers.ModelSerializer):
    processed_by_name = serializers.CharField(source='processed_by.get_full_name', read_only=True)

    class Meta:
        model = Order
        fields = ['id', 'full_name', 'school_name', 'email', 'whatsapp_number', 'status',
                  'processed_by_name', 'processed_at', 'created_at']


class OrderDetailSerializer(serializers.ModelSerializer):
    processed_by_name = serializers.CharField(source='processed_by.get_full_name', read_only=True)
    referred_by_name = serializers.CharField(source='referred_by.name', read_only=True, default=None)

    class Meta:
        model = Order
        fields = ['id', 'full_name', 'occupation', 'school_name', 'whatsapp_number', 'email',
                  'region', 'division', 'sub_division', 'message', 'principal_name', 'education_category', 'school_type', 'subsystem', 'ownership', 'school_phone', 'address', 'website', 'registration_number', 'year_founded', 'student_count', 'teacher_count', 'campuses', 'classes_offered', 'current_system', 'fee_collection', 'modules_interest', 'internet_access', 'preferred_language', 'preferred_start', 'status', 'processed_by',
                  'processed_by_name', 'processed_at', 'notes', 'created_at', 'updated_at',
                  'referral_code', 'referred_by_name']


class OrderCreateSerializer(serializers.ModelSerializer):
    """The public request form, which may carry the code of whoever sent them."""

    referral_code = serializers.CharField(
        max_length=12, required=False, allow_blank=True, write_only=True
    )

    class Meta:
        model = Order
        fields = ['full_name', 'occupation', 'school_name', 'whatsapp_number', 'email',
                  'region', 'division', 'sub_division', 'message', 'principal_name', 'education_category', 'school_type', 'subsystem', 'ownership', 'school_phone', 'address', 'website', 'registration_number', 'year_founded', 'student_count', 'teacher_count', 'campuses', 'classes_offered', 'current_system', 'fee_collection', 'modules_interest', 'internet_access', 'preferred_language', 'preferred_start', 'referral_code']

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

    def create(self, validated_data):
        from apps.users.referrals import resolve_referrer

        code = (validated_data.pop('referral_code', '') or '').strip().upper()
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
