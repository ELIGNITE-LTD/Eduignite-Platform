"""Second email route: send through a normal mailbox (address + app password) over SMTP.

The founders type the address and the app password once; the server and port are worked out from the address (Gmail, Outlook,
Zoho, Yahoo, or the mail host named in the domain's MX record) and can be overridden. Mail goes out as the mailbox itself, which is
what mailbox providers require, with the intended sender shown as the display name and replies pointed where they should go.
"""

from __future__ import annotations

import base64
import logging
import re
import smtplib
import socket
import ssl
from email.message import EmailMessage
from email.utils import formataddr

logger = logging.getLogger(__name__)

KNOWN_HOSTS = {
    "gmail.com": ("smtp.gmail.com", 587), "googlemail.com": ("smtp.gmail.com", 587),
    "outlook.com": ("smtp.office365.com", 587), "hotmail.com": ("smtp.office365.com", 587), "live.com": ("smtp.office365.com", 587),
    "office365.com": ("smtp.office365.com", 587),
    "yahoo.com": ("smtp.mail.yahoo.com", 587), "ymail.com": ("smtp.mail.yahoo.com", 587),
    "zoho.com": ("smtp.zoho.com", 587), "zohomail.com": ("smtp.zoho.com", 587),
    "icloud.com": ("smtp.mail.me.com", 587),
}
MX_HINTS = (
    ("google.com", ("smtp.gmail.com", 587)), ("googlemail.com", ("smtp.gmail.com", 587)),
    ("outlook.com", ("smtp.office365.com", 587)), ("protection.outlook", ("smtp.office365.com", 587)),
    ("zoho.com", ("smtp.zoho.com", 587)), ("zoho.eu", ("smtp.zoho.eu", 587)),
    ("secureserver.net", ("smtpout.secureserver.net", 587)), ("hostinger", ("smtp.hostinger.com", 587)),
)


class SmtpProblem(Exception):
    """A message the founders can read, never a stack trace."""


def clean_password(value: str) -> str:
    """App passwords are often shown in groups ("abcd efgh ijkl"); the spaces are not part of the password."""
    return re.sub(r"\s+", "", value or "")


def guess_host(email: str) -> tuple[str, int]:
    domain = (email.rsplit("@", 1)[-1] or "").strip().lower()
    if domain in KNOWN_HOSTS:
        return KNOWN_HOSTS[domain]
    try:  # the mail host of the domain's own MX record (companies on Google, Microsoft, Zoho...)
        import dns.resolver  # type: ignore

        records = sorted(dns.resolver.resolve(domain, "MX"), key=lambda r: r.preference)
        mx = str(records[0].exchange).rstrip(".").lower() if records else ""
        for needle, found in MX_HINTS:
            if needle in mx:
                return found
    except Exception:  # noqa: BLE001
        pass
    return (f"smtp.{domain}", 587)


def resolve_server(email: str, host: str = "", port: int = 0) -> tuple[str, int]:
    guessed_host, guessed_port = guess_host(email)
    return (host.strip() or guessed_host, int(port) if port else guessed_port)


def _connect(host: str, port: int, timeout: int = 20) -> smtplib.SMTP:
    if port == 465:
        return smtplib.SMTP_SSL(host, port, timeout=timeout, context=ssl.create_default_context())
    server = smtplib.SMTP(host, port, timeout=timeout)
    server.ehlo()
    server.starttls(context=ssl.create_default_context())
    server.ehlo()
    return server


def explain(exc: Exception, host: str, port: int) -> str:
    if isinstance(exc, smtplib.SMTPAuthenticationError):
        return ("The mailbox refused the password. Use the app password the mail provider gave you (not the normal account password), "
                "and check that the address is typed exactly.")
    if isinstance(exc, (socket.gaierror,)):
        return f"The mail server {host} could not be found. Check the address, or enter the server name yourself."
    if isinstance(exc, (socket.timeout, TimeoutError, ConnectionRefusedError, OSError)):
        return f"Could not reach {host} on port {port}. Check the server and port, or try 465."
    if isinstance(exc, smtplib.SMTPException):
        return f"The mail server answered with an error: {str(exc)[:160]}"
    return "The mailbox could not be used."


def verify(email: str, password: str, host: str = "", port: int = 0) -> tuple[str, int]:
    """Log in to the mailbox without sending anything. Returns the server used, or raises SmtpProblem."""
    host, port = resolve_server(email, host, port)
    try:
        server = _connect(host, port)
        try:
            server.login(email, clean_password(password))
        finally:
            try:
                server.quit()
            except Exception:  # noqa: BLE001
                pass
    except Exception as exc:  # noqa: BLE001
        logger.warning("SMTP check failed for %s via %s:%s: %s", email, host, port, exc)
        raise SmtpProblem(explain(exc, host, port)) from exc
    return host, port


def send(*, email: str, password: str, host: str, port: int, to_email: str, to_name: str, subject: str, html: str, text: str,
         sender_name: str, reply_to_email: str | None, attachments: list[dict], headers: dict | None) -> None:
    """Send one message. Raises on any failure."""
    msg = EmailMessage()
    msg["From"] = formataddr((sender_name or "EduIgnite", email))
    msg["To"] = formataddr((to_name or "", to_email))
    msg["Subject"] = subject
    if reply_to_email:
        msg["Reply-To"] = reply_to_email
    for key, value in (headers or {}).items():
        if re.fullmatch(r"[A-Za-z0-9-]+", key) and key.lower() not in {"from", "to", "subject"}:
            msg[key] = str(value)
    msg.set_content(text or "")
    msg.add_alternative(html, subtype="html")
    for item in attachments or []:
        msg.add_attachment(base64.b64decode(item["content"]), maintype="application", subtype="pdf" if str(item["name"]).lower().endswith(".pdf") else "octet-stream", filename=item["name"])
    server = _connect(host, port)
    try:
        server.login(email, clean_password(password))
        server.send_message(msg)
    finally:
        try:
            server.quit()
        except Exception:  # noqa: BLE001
            pass
