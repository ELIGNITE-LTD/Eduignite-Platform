"""Mistyped email domains.

An address like ``teacher@gmal.com`` never reaches the person: the email bounces (or, worse, lands with whoever owns the typo
domain), and every bounce makes the sending mailbox look more like a spammer to Gmail, so the next school's email is more likely
to end up in spam. So a known typo of a big provider is refused where an address is typed in, and never emailed.
"""

from __future__ import annotations

PROVIDER_TYPOS = {
    # gmail.com
    "gmal.com": "gmail.com", "gmial.com": "gmail.com", "gamil.com": "gmail.com", "gmai.com": "gmail.com", "gmil.com": "gmail.com",
    "gmali.com": "gmail.com", "gmaill.com": "gmail.com", "gmeil.com": "gmail.com", "gnail.com": "gmail.com", "gmsil.com": "gmail.com",
    "gmail.co": "gmail.com", "gmail.cm": "gmail.com", "gmail.con": "gmail.com", "gmail.cmo": "gmail.com", "gmail.om": "gmail.com",
    "gmail.comm": "gmail.com", "gmail.coom": "gmail.com", "gmail.fr": "gmail.com", "gmail.cim": "gmail.com", "gmail.vom": "gmail.com",
    # yahoo.com / yahoo.fr
    "yaho.com": "yahoo.com", "yahooo.com": "yahoo.com", "yaoo.com": "yahoo.com", "yhoo.com": "yahoo.com", "yahou.com": "yahoo.com",
    "yahoo.co": "yahoo.com", "yahoo.con": "yahoo.com", "yahoo.cm": "yahoo.com", "yahoo.om": "yahoo.com", "yaho.fr": "yahoo.fr",
    "yahooo.fr": "yahoo.fr", "yahoo.f": "yahoo.fr",
    # hotmail / outlook
    "hotmial.com": "hotmail.com", "hotmai.com": "hotmail.com", "hotmal.com": "hotmail.com", "hotmil.com": "hotmail.com",
    "hotmail.co": "hotmail.com", "hotmail.con": "hotmail.com", "outlok.com": "outlook.com", "outloo.com": "outlook.com",
    "outlook.co": "outlook.com", "outlook.con": "outlook.com", "oulook.com": "outlook.com",
}


def _domain(email: str | None) -> str:
    value = (email or "").strip().lower()
    return value.rsplit("@", 1)[1] if "@" in value else ""


def is_mistyped(email: str | None) -> bool:
    return _domain(email) in PROVIDER_TYPOS


def suggestion(email: str | None) -> str | None:
    """The corrected address for a known typo (``ama@gmal.com`` -> ``ama@gmail.com``), else None."""
    value = (email or "").strip()
    right = PROVIDER_TYPOS.get(_domain(value))
    return f"{value.rsplit('@', 1)[0]}@{right}" if right else None


def typo_error(email: str | None, lang: str = "en") -> str | None:
    """The message shown under the email field for a mistyped domain, or None when the address looks fine."""
    fixed = suggestion(email)
    if not fixed:
        return None
    if lang == "fr":
        return f"Cette adresse semble mal saisie. Vouliez-vous dire {fixed} ?"
    return f"This address looks mistyped. Did you mean {fixed}?"
