"""When school resumes after a report-card period.

The principal sets the date in the report-card section; it is printed in a
banner at the bottom of every report card of that period (see
``ReportCardResumption``). A period is a sequence or a term of one academic
year, keyed like the printed-card records in ``card_verification``.
"""
from .card_verification import scope_key
from .models import ReportCardResumption


def resumption_date(school_id, academic_year, *, sequence=None, term=None) -> str:
    """The resumption date for a period as 'YYYY-MM-DD', or '' when none is set."""
    if sequence is not None:
        academic_year = sequence.academic_year
    if not school_id or not academic_year:
        return ''
    resumes_on = (
        ReportCardResumption.objects
        .filter(school_id=school_id, academic_year=academic_year, scope_key=scope_key(sequence, term))
        .values_list('resumes_on', flat=True)
        .first()
    )
    return resumes_on.isoformat() if resumes_on else ''


def set_resumption_date(school_id, academic_year, resumes_on, *, sequence=None, term=None, set_by=None) -> str:
    """Save (or, with ``resumes_on=None``, remove) a period's date. Returns what is now stored."""
    if sequence is not None:
        academic_year = sequence.academic_year
    key = scope_key(sequence, term)
    rows = ReportCardResumption.objects.filter(school_id=school_id, academic_year=academic_year, scope_key=key)
    if resumes_on is None:
        rows.delete()
        return ''
    ReportCardResumption.objects.update_or_create(
        school_id=school_id, academic_year=academic_year, scope_key=key,
        defaults={'resumes_on': resumes_on, 'set_by': set_by},
    )
    return resumes_on.isoformat()
