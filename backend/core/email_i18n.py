"""Language of the emails a school's people receive.

A francophone school gets French, an anglophone school English, a bilingual school both (English first, then French, in one message).
Schools with no subsystem set fall back to English plus French, so nobody is left with a message they cannot read.
"""

from __future__ import annotations

EN, FR = "en", "fr"


def languages_for(school) -> list[str]:
    subsystem = (getattr(school, "subsystem", "") or "").strip().lower()
    if subsystem == "francophone":
        return [FR]
    if subsystem == "anglophone":
        return [EN]
    return [EN, FR]


def pick(lang: str, en: str, fr: str) -> str:
    return fr if lang == FR else en


def combine(parts: list[dict]) -> dict:
    """Merge one rendered message per language into the single message that is sent."""
    if len(parts) == 1:
        return parts[0]
    divider = '<hr style="border:none;border-top:2px solid #dce7f0;margin:28px 0;">'
    return {
        "subject": " / ".join(p["subject"] for p in parts),
        "title": " / ".join(p["title"] for p in parts),
        "preheader": " / ".join(p["preheader"] for p in parts),
        "body": divider.join(p["body"] for p in parts),
        "text": "\n\n----------\n\n".join(p["text"] for p in parts),
    }
