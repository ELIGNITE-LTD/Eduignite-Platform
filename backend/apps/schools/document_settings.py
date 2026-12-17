"""Centralised document settings: which template and colours a school uses for
each document EduIgnite generates.

The registry below is the single source of truth for the document types, the
templates each one offers, the colour variables a template reads and their
default values. A school that never opens Document Settings has no rows and
every document resolves to its ``classic`` template with the default colours,
which is exactly the design documents had before this feature existed.

Rows live in ``DocumentSetting`` (one per school and document type). Everything
here works on a school passed in by the caller; the views pass ``user.school``
only, so one school can never read or change another school's settings.
"""
import re

HEX_RE = re.compile(r'^#[0-9a-fA-F]{6}$')

LEVELS = ('basic', 'secondary', 'higher')

#: The colour variables a template may read, with the label shown to schools.
COLOR_LABELS = {
    'primary': 'Primary colour',
    'secondary': 'Secondary colour',
    'header_bg': 'Header background',
    'table_header': 'Table header',
    'accent': 'Highlight / accent',
}


def _t(key, name, description, version=1):
    return {'key': key, 'name': name, 'description': description, 'version': version}


#: Document types. ``levels`` lists the education levels that really generate
#: the document; ``colors`` holds the defaults (today's design) in the order
#: they are shown. The first template of every type is the default.
DOCUMENT_TYPES = [
    {
        'key': 'report_card',
        'name': 'Report Cards',
        'description': 'Term and annual report cards printed for parents.',
        'levels': ('basic', 'secondary'),
        'colors': {
            'primary': '#173a5b', 'secondary': '#67d0e4', 'header_bg': '#ffffff',
            'table_header': '#173a5b', 'accent': '#15809a',
        },
        'templates': [
            _t('classic', 'Classic Academic', 'The official EduIgnite card: navy headings, bordered tables and the bilingual header.'),
            _t('modern', 'Modern Professional', 'A coloured title band, rounded panels and soft tinted rows.'),
            _t('minimal', 'Minimal Academic', 'Clean black-on-white layout with thin rules; economical to print.'),
            _t('detailed', 'Detailed Performance', 'Adds the class average and grade of every subject beside the student\'s mark.'),
            _t('contemporary', 'Contemporary School Design', 'A bold side ribbon in the school colour with card-style summaries.'),
        ],
    },
    {
        'key': 'transcript',
        'name': 'Academic Transcripts',
        'description': 'Official multi-year transcript of First and Second Cycle results.',
        'levels': ('secondary',),
        'colors': {
            'primary': '#17385a', 'secondary': '#e8eef5', 'header_bg': '#ffffff',
            'table_header': '#17385a', 'accent': '#17385a',
        },
        'templates': [
            _t('classic', 'Classic Transcript', 'Serif headings, navy cycle bars and boxed identity panel.'),
            _t('modern', 'Modern Transcript', 'Coloured header band and tinted level columns.'),
            _t('minimal', 'Minimal Transcript', 'Thin rules and no fills; economical to print.'),
        ],
    },
    {
        'key': 'fee_receipt',
        'name': 'School Fees Receipts',
        'description': 'Receipts issued when a fee payment is recorded.',
        'levels': LEVELS,
        'colors': {
            'primary': '#173a5b', 'secondary': '#f5f9fc', 'header_bg': '#ffffff',
            'table_header': '#0e243c', 'accent': '#15809a',
        },
        'templates': [
            _t('classic', 'Classic Receipt', 'The two-copy EduIgnite receipt (school copy and payer copy).'),
            _t('banner', 'Coloured Banner', 'A full-width coloured title band in the school colour.'),
            _t('minimal', 'Minimal Receipt', 'Black-on-white with thin rules; economical to print.'),
        ],
    },
    {
        'key': 'id_card',
        'name': 'Student Identification Cards',
        'description': 'Student and staff ID cards.',
        'levels': ('basic', 'secondary'),
        'colors': {
            'primary': '#0b2a5b', 'secondary': '#fcd116', 'header_bg': '#0b2a5b',
            'table_header': '#0b2a5b', 'accent': '#0a7a3f',
        },
        'templates': [
            _t('classic', 'Classic Card', 'The national-colours card with the school colour band.'),
            _t('school_colour', 'School Colour Card', 'The whole header in the school colour, without the national stripe.'),
        ],
    },
    {
        'key': 'certificate',
        'name': 'Certificates',
        'description': 'Honour roll certificates and school attendance / leaving certificates.',
        'levels': ('basic', 'secondary'),
        'colors': {
            'primary': '#17385a', 'secondary': '#c9a227', 'header_bg': '#ffffff',
            'table_header': '#17385a', 'accent': '#c9a227',
        },
        'templates': [
            _t('classic', 'Classic Certificate', 'Gold double border with serif lettering.'),
            _t('modern', 'Modern Certificate', 'Coloured corner bands and a sans-serif title.'),
            _t('minimal', 'Minimal Certificate', 'A single thin frame; economical to print.'),
        ],
    },
    {
        'key': 'library_document',
        'name': 'Library Documents',
        'description': 'Library request slips, loan receipts and official library records.',
        'levels': ('basic', 'secondary'),
        'colors': {
            'primary': '#173a5b', 'secondary': '#f1f5f9', 'header_bg': '#ffffff',
            'table_header': '#173a5b', 'accent': '#15809a',
        },
        'templates': [
            _t('classic', 'Classic Library Record', 'The standard library slip and record.'),
            _t('banner', 'Coloured Banner', 'Title band in the school colour.'),
        ],
    },
    {
        'key': 'official_list',
        'name': 'Examination Documents & Official Lists',
        'description': 'Examination results, class and staff lists, fee statements, attendance and results reports.',
        'levels': LEVELS,
        'colors': {
            'primary': '#173a5b', 'secondary': '#67d0e4', 'header_bg': '#ffffff',
            'table_header': '#173a5b', 'accent': '#15809a',
        },
        'templates': [
            _t('classic', 'Classic Official List', 'Bilingual letterhead and navy table header.'),
            _t('banner', 'Coloured Banner', 'Letterhead on a band in the school colour.'),
        ],
    },
]

_BY_KEY = {doc['key']: doc for doc in DOCUMENT_TYPES}


class DocumentSettingsError(ValueError):
    def __init__(self, errors):
        super().__init__(str(errors))
        self.errors = errors


def school_level(school):
    level = getattr(school, 'education_category', '') or 'secondary'
    return level if level in LEVELS else 'secondary'


def document_type(key):
    return _BY_KEY.get(key)


def types_for_school(school):
    """Document types this school really generates (by its education level)."""
    level = school_level(school)
    return [doc for doc in DOCUMENT_TYPES if level in doc['levels']]


def default_template(doc):
    return doc['templates'][0]


def _template(doc, key):
    return next((t for t in doc['templates'] if t['key'] == key), None)


def _luminance(hex_colour):
    value = hex_colour.lstrip('#')
    channels = [int(value[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    linear = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]


def contrast_ratio(a, b):
    la, lb = sorted((_luminance(a), _luminance(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


#: Red is reserved for failing marks on report cards and transcripts, so a
#: colour too close to it could hide that meaning. Hue window in degrees.
def _is_reserved_red(hex_colour):
    value = hex_colour.lstrip('#')
    r, g, b = (int(value[i:i + 2], 16) for i in (0, 2, 4))
    hi, lo = max(r, g, b), min(r, g, b)
    if hi == 0 or (hi - lo) / hi < 0.55 or hi < 120:
        return False  # greys, pastels and very dark colours are fine
    if hi != r:
        return False
    hue = (60 * ((g - b) / (hi - lo))) % 360
    return hue <= 12 or hue >= 345


def validate_colors(doc, colors):
    """Clean ``colors`` for ``doc``; raise DocumentSettingsError on bad values.

    Only the document's own variables are accepted, as #RRGGBB. Colours used
    behind white text (primary, table header) must keep a 3:1 contrast with
    white, and on report cards and transcripts no colour may be a pure red,
    which stays reserved for failing results.
    """
    if colors is None:
        return {}
    if not isinstance(colors, dict):
        raise DocumentSettingsError({'colors': 'Colours must be an object of name -> #RRGGBB.'})
    errors, cleaned = {}, {}
    for name, value in colors.items():
        if name not in doc['colors']:
            errors[name] = 'This document has no such colour.'
            continue
        text = str(value or '').strip()
        if not HEX_RE.match(text):
            errors[name] = 'Use a hex colour such as #1e3a8a.'
            continue
        text = text.lower()
        if name in ('primary', 'table_header') and contrast_ratio(text, '#ffffff') < 3:
            errors[name] = 'Too light: white text on this colour would be hard to read. Choose a darker colour.'
            continue
        if doc['key'] in ('report_card', 'transcript') and _is_reserved_red(text):
            errors[name] = 'Red is reserved for failing marks on academic documents. Choose another colour.'
            continue
        cleaned[name] = text
    if errors:
        raise DocumentSettingsError({'colors': errors})
    return cleaned


def resolve(doc, setting=None):
    """The effective style of ``doc`` for one school (``setting`` may be None)."""
    template = default_template(doc)
    colors = dict(doc['colors'])
    customized = False
    if setting is not None:
        chosen = _template(doc, setting.template_key)
        if chosen is not None:
            template = chosen
        for name, value in (setting.colors or {}).items():
            if name in colors and isinstance(value, str) and HEX_RE.match(value):
                colors[name] = value.lower()
        customized = template['key'] != default_template(doc)['key'] or colors != doc['colors']
    return {
        'document_type': doc['key'],
        'template': template['key'],
        'template_version': (setting.template_version if setting is not None and setting.template_key == template['key']
                             else template['version']),
        'colors': colors,
        'customized': customized,
    }


def _settings_by_type(school):
    from .models import DocumentSetting

    return {row.document_type: row for row in DocumentSetting.objects.filter(school=school)}


def resolved_styles(school):
    """``{document_type: style}`` for every document the school generates."""
    if school is None:
        return {}
    rows = _settings_by_type(school)
    return {doc['key']: resolve(doc, rows.get(doc['key'])) for doc in types_for_school(school)}


def style_for(school, key):
    """Effective style of one document type for ``school`` (defaults on any problem)."""
    doc = document_type(key)
    if doc is None:
        return None
    if school is None:
        return resolve(doc)
    try:
        from .models import DocumentSetting

        return resolve(doc, DocumentSetting.objects.filter(school=school, document_type=key).first())
    except Exception:  # noqa: BLE001 - a style problem must never block a document
        return resolve(doc)


def library_payload(school):
    """The Document Settings dashboard: every document with its options and current style."""
    rows = _settings_by_type(school)
    documents = []
    for doc in types_for_school(school):
        row = rows.get(doc['key'])
        documents.append({
            'key': doc['key'],
            'name': doc['name'],
            'description': doc['description'],
            'templates': doc['templates'],
            'default_template': default_template(doc)['key'],
            'default_colors': doc['colors'],
            'color_labels': {name: COLOR_LABELS[name] for name in doc['colors']},
            'style': resolve(doc, row),
            'updated_at': row.updated_at.isoformat() if row is not None else None,
        })
    return {'education_level': school_level(school), 'documents': documents}


def save_setting(school, key, *, template=None, colors=None, user=None):
    """Create or update the school's setting for document ``key``."""
    from .models import DocumentSetting

    doc = document_type(key)
    if doc is None or doc not in types_for_school(school):
        raise DocumentSettingsError({'document_type': 'This document is not available for your institution.'})
    row = DocumentSetting.objects.filter(school=school, document_type=key).first()
    template_key = template if template is not None else (row.template_key if row else default_template(doc)['key'])
    chosen = _template(doc, template_key)
    if chosen is None:
        raise DocumentSettingsError({'template': 'Unknown template for this document.'})
    if colors is not None:
        cleaned = validate_colors(doc, colors)
        # Store only what differs from the defaults, so a later change of a
        # default reaches every school that never picked that colour.
        stored_colors = {name: value for name, value in cleaned.items() if value != doc['colors'][name]}
    else:
        stored_colors = dict(row.colors) if row else {}
    if row is None:
        row = DocumentSetting(school=school, document_type=key)
    row.template_key = chosen['key']
    row.template_version = chosen['version']
    row.colors = stored_colors
    row.updated_by = user if getattr(user, 'pk', None) else None
    row.save()
    return row


def reset_setting(school, key):
    """Back to the default template and colours (deletes the row)."""
    from .models import DocumentSetting

    doc = document_type(key)
    if doc is None or doc not in types_for_school(school):
        raise DocumentSettingsError({'document_type': 'This document is not available for your institution.'})
    DocumentSetting.objects.filter(school=school, document_type=key).delete()
    return resolve(doc)
