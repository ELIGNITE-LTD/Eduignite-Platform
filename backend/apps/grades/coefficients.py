"""Per-class subject coefficients.

A subject's coefficient can differ from one class to another (Maths can count
5 in Form 5 and 2 in Form 1). The value a class uses lives on its
``ClassSubject`` link; when the link has none, the subject's own coefficient
is the default. Everything that weights marks reads the coefficient through
here, so a change made for one class never moves the other classes.
"""
from decimal import Decimal


def _dec(value):
    return Decimal(str(value if value not in (None, '') else '1'))


def link_coefficient(class_subject):
    """The coefficient ``class_subject``'s class uses for its subject."""
    if class_subject.coefficient is not None:
        return _dec(class_subject.coefficient)
    return _dec(class_subject.subject.coefficient)


class ClassCoefficients:
    """Looks up the coefficient a subject has in a class, loading each class's links once.

    Make one per request or report run and reuse it across students and
    subjects, so a whole class costs one query instead of one per mark.
    """

    def __init__(self):
        self._by_class = {}

    def _overrides(self, class_id):
        if class_id not in self._by_class:
            from .models import ClassSubject

            self._by_class[class_id] = {
                subject_id: coefficient
                for subject_id, coefficient in ClassSubject.objects.filter(
                    school_class_id=class_id, coefficient__isnull=False,
                ).values_list('subject_id', 'coefficient')
            }
        return self._by_class[class_id]

    def get(self, subject, school_class=None):
        """Coefficient of ``subject`` in ``school_class`` (an instance or an id; None means the default)."""
        class_id = getattr(school_class, 'pk', school_class)
        if class_id:
            override = self._overrides(class_id).get(subject.pk)
            if override is not None:
                return _dec(override)
        return _dec(subject.coefficient)


def grade_coefficient(grade, lookup=None):
    """Coefficient that weighs ``grade``: the one its class used for its subject."""
    return (lookup or ClassCoefficients()).get(grade.subject, grade.school_class_id)
