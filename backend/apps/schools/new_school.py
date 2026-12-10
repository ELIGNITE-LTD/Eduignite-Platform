"""What every new school gets right after it is created, wherever it was created from.

Used by the founders' "Add school" form (``SchoolViewSet.create``) and by the
"Create school account" button on a school account request
(``apps.orders.school_setup``), so a school made either way starts the same.
Neither step ever blocks the creation of the school: a failure is logged.
"""

import logging

from core.email_service import send_school_onboarding_email

logger = logging.getLogger(__name__)


def install_default_apps(school, by=None):
    """Turn on everything the school's subscription includes, so it is usable at once."""
    try:
        from apps.registry import api as registry_api

        registry_api.install_defaults(school, by=by)
    except Exception as exc:  # noqa: BLE001 - never block school creation
        logger.warning("Default app install failed for %s: %s", school.id, exc)


def send_welcome_email(school):
    """The welcome email (matricule, onboarding dossier, activation guide) to the school's official address."""
    try:
        return bool(send_school_onboarding_email(school, getattr(school, 'principal_user', None)))
    except Exception as exc:  # noqa: BLE001 - never block school creation
        logger.warning("School onboarding email failed for %s: %s", school.id, exc)
        return False
