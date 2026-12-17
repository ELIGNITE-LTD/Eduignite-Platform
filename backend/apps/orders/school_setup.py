"""Create a school account straight from a school account request.

The founders' "Create school account" button on a request. Everything the
requester typed into the "Host your school" flow becomes the school and its
administrator account, through the same path as the founders' own "Add school"
form (``SchoolCreateSerializer``), so nobody types the school in a second time:

* the school is created as Pending, exactly as the "Add school" form does;
* its administrator account is created from the request (matricule generated,
  password set by the administrator on first sign-in: "Activate account");
* the school gets its default apps and its welcome email (matricule, onboarding
  dossier, activation guide) at its official address;
* the request is marked processed and linked to the school, which stops a
  second click, or a second founder, from creating it twice. The requester is
  told by email (``notifications.send_order_processed``).

The founder may correct the identity of the school before creating it (name,
short code, head, email, phone): ``draft_from_order`` gives what will be used.
"""

import re
import unicodedata

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from .models import Order

#: What the founder may correct in the dialog before the school is created.
EDITABLE_FIELDS = ('name', 'short_name', 'principal', 'email', 'phone')

#: Region names as the School model stores them (official French names),
#: reached from what older requests may hold (English names, spacing, case).
_REGIONS = {
    'adamaoua': 'Adamaoua', 'adamawa': 'Adamaoua',
    'centre': 'Centre', 'center': 'Centre',
    'est': 'Est', 'east': 'Est',
    'extreme-nord': 'Extrême-Nord', 'far north': 'Extrême-Nord', 'far-north': 'Extrême-Nord',
    'littoral': 'Littoral',
    'nord': 'Nord', 'north': 'Nord',
    'nord-ouest': 'Nord-Ouest', 'north west': 'Nord-Ouest', 'north-west': 'Nord-Ouest', 'northwest': 'Nord-Ouest',
    'ouest': 'Ouest', 'west': 'Ouest',
    'sud': 'Sud', 'south': 'Sud',
    'sud-ouest': 'Sud-Ouest', 'south west': 'Sud-Ouest', 'south-west': 'Sud-Ouest', 'southwest': 'Sud-Ouest',
}

#: Words left out of a short code made from a school's name.
_SMALL_WORDS = {
    'a', 'an', 'and', 'at', 'd', 'de', 'des', 'du', 'en', 'et', 'for', 'in', 'l', 'la', 'le', 'les',
    'of', 'pour', 'the',
}


class SchoolAlreadyCreated(Exception):
    """The request already has its school."""

    def __init__(self, school):
        super().__init__(f'A school account was already created from this request: {school}')
        self.school = school


def _ascii(text):
    return unicodedata.normalize('NFKD', str(text or '')).encode('ascii', 'ignore').decode('ascii')


def _region(value):
    key = re.sub(r'\s+', ' ', _ascii(value).strip().lower())
    return _REGIONS.get(key) or _REGIONS.get(key.replace(' ', '-'), '')


def _phone(*candidates):
    for value in candidates:
        value = str(value or '').strip()
        if not value:
            continue
        digits = re.sub(r'\D', '', value)
        if 9 <= len(digits) <= 15:
            return ('+' if value.startswith('+') else '') + digits
    return ''


def _short_code(name):
    words = re.findall(r'[A-Za-z0-9]+', _ascii(name))
    code = ''.join(w[0] for w in words if w.lower() not in _SMALL_WORDS)
    if len(code) < 2:
        code = ''.join(words)[:6]
    return code.upper()[:12] or 'SCHOOL'


def unique_school_id(code, taken=None):
    """``code``, or ``code-2``, ``code-3``... the first that no school uses yet."""
    from apps.schools.models import School

    base = re.sub(r'[^A-Za-z0-9_-]+', '-', str(code or '').strip().upper()).strip('-')[:40] or 'SCHOOL'
    candidate, n = base, 2
    while School.objects.filter(pk=candidate).exists() or (taken and candidate in taken):
        candidate = f'{base}-{n}'
        n += 1
    return candidate


def _level_fields(order):
    """Education level, kind of basic school and type of secondary school, from the request's answers."""
    level = order.education_category if order.education_category in ('basic', 'secondary', 'higher') else 'secondary'
    sections = [s for s in (order.sections or []) if isinstance(s, str)]
    out = {'education_category': level, 'school_type': 'general'}
    if level == 'basic':
        basic = [s for s in sections if s in ('nursery', 'primary')]
        if len(basic) == 1:
            out['basic_section'] = basic[0]  # both, or none said: a nursery + primary school
    elif level == 'secondary':
        if order.school_type in ('general', 'technical', 'mixed'):
            out['school_type'] = order.school_type
        elif sections:
            general = 'general' in sections
            technical = bool({'technical', 'commercial'} & set(sections))
            out['school_type'] = 'mixed' if general and technical else ('technical' if technical else 'general')
    return out


def draft_from_order(order):
    """The school that "Create school account" would create from this request."""
    name = re.sub(r'\s+', ' ', order.school_name or '').strip()
    code = _short_code(name)
    subsystem = order.subsystem if order.subsystem in ('francophone', 'anglophone', 'bilingual') else (
        'anglophone' if order.preferred_language == 'en' else 'francophone'
    )
    place = (order.town or order.sub_division or order.division or order.region or '').strip()
    level = _level_fields(order)
    higher = level['education_category'] == 'higher'
    return {
        'name': name[:255],
        'short_name': unique_school_id(code),
        'principal': (order.principal_name or order.full_name or '').strip()[:255],
        'email': (order.email or '').strip(),
        'phone': _phone(order.school_phone, order.whatsapp_number),
        **level,
        'subsystem': subsystem,
        'region': _region(order.region),
        'division': (order.division or '').strip()[:100],
        'sub_division': (order.sub_division or '').strip()[:100],
        'city_village': (order.town or '').strip()[:100],
        'address': (order.address or '').strip()[:255],
        'location': place[:255] or name[:255],
        'founded_year': order.year_founded,
        'opening_number': (getattr(order, 'opening_number', '') or '').strip()[:255],
        'matriculation_number': (getattr(order, 'matriculation_number', '') or '').strip()[:100],
        'motto': '' if higher else 'Discipline - Work - Success',
        'description': '',
        'status': 'Pending',
    }


def _payload(order, changes):
    data = draft_from_order(order)
    for field in EDITABLE_FIELDS:
        if field in (changes or {}) and changes[field] is not None:
            data[field] = str(changes[field]).strip()
    data['short_name'] = re.sub(r'[^A-Za-z0-9_-]+', '-', data['short_name'].upper()).strip('-')[:50]
    data['id'] = data['short_name']
    if data.get('basic_section') is None:
        data.pop('basic_section', None)
    if data.get('founded_year') is None:
        data.pop('founded_year', None)
    return data


def create_school_from_order(order_id, *, actor, changes=None, request=None):
    """Create the school and its administrator from request ``order_id``.

    Returns ``(order, school)``. Raises ``Order.DoesNotExist``,
    ``SchoolAlreadyCreated``, or DRF ``ValidationError`` (field errors keyed by
    the school's field names, e.g. ``email`` already used by another account).
    """
    from apps.schools.models import School
    from apps.schools.new_school import install_default_apps, send_welcome_email
    from apps.schools.serializers import SchoolCreateSerializer

    with transaction.atomic():
        order = Order.objects.select_for_update().get(pk=order_id)
        if order.school_id:
            raise SchoolAlreadyCreated(order.school)
        data = _payload(order, changes)
        if School.objects.filter(pk=data['id']).exists():
            raise serializers.ValidationError({'short_name': [f'The short code {data["id"]} is already used by another school.']})
        serializer = SchoolCreateSerializer(data=data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        school = serializer.save()
        install_default_apps(school, by=actor)

        who = getattr(actor, 'name', '') or getattr(actor, 'matricule', '') or 'a founder'
        line = (f'{timezone.now():%Y-%m-%d %H:%M} - School account created from this request by {who}: '
                f'{school.name} ({school.id}), administrator matricule {school.matricule}.')
        order.school = school
        order.status = 'processed'
        order.processed_by = actor
        order.processed_at = timezone.now()
        order.notes = f'{order.notes.rstrip()}\n{line}'.strip() if order.notes else line
        order.save()  # the "processed" email to the requester goes after commit (signals.py)

        school_id = school.pk
        transaction.on_commit(lambda: send_welcome_email(School.objects.get(pk=school_id)))
    return order, school
