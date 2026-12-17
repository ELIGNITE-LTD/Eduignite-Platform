from django.db import models


class TimeStampedModel(models.Model):
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class Order(TimeStampedModel):
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('contacted', 'Contacted'),
        ('processed', 'Processed'),
        ('rejected', 'Rejected'),
    ]

    full_name = models.CharField(max_length=255)
    occupation = models.CharField(max_length=255)
    school_name = models.CharField(max_length=255)
    whatsapp_number = models.CharField(max_length=20)
    email = models.EmailField()
    region = models.CharField(max_length=255)
    division = models.CharField(max_length=255)
    sub_division = models.CharField(max_length=255)
    message = models.TextField(blank=True)
    # Everything the founder office needs to set a school up without a second
    # round of questions. All optional at the database level so older requests
    # and API callers keep working; the public form asks for the key ones.
    principal_name = models.CharField(max_length=255, blank=True, default='')
    education_category = models.CharField(max_length=20, blank=True, default='')
    school_type = models.CharField(max_length=20, blank=True, default='')
    subsystem = models.CharField(max_length=20, blank=True, default='')
    ownership = models.CharField(max_length=20, blank=True, default='')
    school_phone = models.CharField(max_length=30, blank=True, default='')
    address = models.CharField(max_length=255, blank=True, default='')
    website = models.CharField(max_length=255, blank=True, default='')
    registration_number = models.CharField(max_length=100, blank=True, default='')
    year_founded = models.PositiveSmallIntegerField(null=True, blank=True)
    # Secondary schools: the opening (authorisation) reference and the
    # government Matriculation No., copied onto the school when it is created.
    opening_number = models.CharField(max_length=255, blank=True, default='')
    matriculation_number = models.CharField(max_length=100, blank=True, default='')
    student_count = models.PositiveIntegerField(null=True, blank=True)
    teacher_count = models.PositiveIntegerField(null=True, blank=True)
    campuses = models.PositiveSmallIntegerField(null=True, blank=True)
    classes_offered = models.CharField(max_length=255, blank=True, default='')
    current_system = models.CharField(max_length=255, blank=True, default='')
    fee_collection = models.CharField(max_length=255, blank=True, default='')
    modules_interest = models.JSONField(default=list, blank=True)
    internet_access = models.CharField(max_length=20, blank=True, default='')
    preferred_language = models.CharField(max_length=5, blank=True, default='')
    preferred_start = models.CharField(max_length=60, blank=True, default='')
    # Answers of the guided request flow that depend on the school's level:
    # secondary sections (general / technical / commercial), basic levels
    # (nursery / primary), and whether a higher school is an institute or a university.
    town = models.CharField(max_length=120, blank=True, default='')
    sections = models.JSONField(default=list, blank=True)
    institution_type = models.CharField(max_length=20, blank=True, default='')
    # Optional document proving the school exists (authorisation, letterhead...),
    # kept as a data URL like other small uploads on the platform.
    document_name = models.CharField(max_length=255, blank=True, default='')
    document_type = models.CharField(max_length=100, blank=True, default='')
    document_data = models.TextField(blank=True, default='')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='pending')
    processed_by = models.ForeignKey('users.User', on_delete=models.SET_NULL, null=True, blank=True)
    processed_at = models.DateTimeField(null=True, blank=True)
    notes = models.TextField(blank=True, help_text="Internal executive notes")
    # Who sent this school our way. The code is kept exactly as it arrived,
    # even when it matches nobody, so a mistyped or retired link can still be
    # traced rather than silently discarded.
    referral_code = models.CharField(max_length=12, blank=True, default='', db_index=True)
    referred_by = models.ForeignKey(
        'users.User',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='referred_orders',
    )
    # The school account created from this request with the founder's
    # "Create school account" button. Set once; it is what stops a second click
    # (or a second founder) from creating the same school twice.
    school = models.ForeignKey(
        'schools.School',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='account_requests',
    )

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['status', 'created_at']),
            models.Index(fields=['email']),
        ]

    def __str__(self):
        return f"{self.full_name} - {self.school_name}"


class EmailNotificationLog(models.Model):
    """One row per account-request email already sent (or being sent).

    ``key`` is unique, so a retry, a double click or two workers racing for the
    same event can claim it only once: whoever inserts the row sends the email.
    A failed send removes the claim so the event can be retried.
    """

    key = models.CharField(max_length=190, unique=True)
    event = models.CharField(max_length=60)
    recipient = models.CharField(max_length=254, blank=True)
    sent_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-sent_at']

    def __str__(self):
        return f'{self.event} -> {self.recipient}'
