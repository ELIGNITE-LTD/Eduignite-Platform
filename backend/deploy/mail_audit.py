"""Read-only email audit, run inside the live web container by the studio-server workflow (stage mail-audit).

Prints, without names and with every address cut to its domain:
  * whether the chosen route can log in (nothing is sent),
  * the newest rows of the failed-email outbox,
  * schools and school staff created in the last 30 days, and whether each one's welcome email went out,
  * what the mailbox itself received back: bounces and "message blocked" notices (IMAP, read-only).
"""

import imaplib
import re
import ssl
from datetime import timedelta
from email import message_from_bytes
from email.header import decode_header, make_header

from django.contrib.auth import get_user_model
from django.utils import timezone

from apps.platform import runtime_config as rc
from apps.platform.models import FailedEmail
from apps.schools.models import School
from core import email_service as es
from core import email_transport as et

ADDRESS = re.compile(r"[A-Za-z0-9._%+'-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})")


def mask(text):
    return ADDRESS.sub(r"***@\1", str(text or ""))


def domain(addr):
    addr = (addr or "").strip().lower()
    return "@" + addr.split("@", 1)[1] if "@" in addr else "(no address)"


def outbox_state(event, addr):
    if not addr:
        return "-"
    rows = list(FailedEmail.objects.filter(event=event, to_email__iexact=addr).values_list("status", flat=True)[:3])
    return ",".join(rows) or "never failed"


now = timezone.now()
since = now - timedelta(days=30)
User = get_user_model()
print("now:", now.strftime("%Y-%m-%d %H:%M %Z"), "| route:", rc.email_provider())

account = rc.smtp_account()
try:
    host, port = et.verify(account["email"], account["password"], account["host"], account["port"])
    print("mailbox login:", "OK", host, port, "| mailbox", domain(account["email"]))
except Exception as exc:  # noqa: BLE001
    print("mailbox login: FAILED |", mask(exc))

print("\n== outbox, newest 25")
for r in FailedEmail.objects.order_by("-created_at")[:25]:
    print(r.created_at.strftime("%m-%d %H:%M"), r.event, r.status, "tries", r.attempts,
          "sent", r.sent_at.strftime("%m-%d %H:%M") if r.sent_at else "-", domain(r.to_email), "|", mask(r.last_error)[:90])

print("\n== schools created in the last 30 days")
for s in School.objects.filter(created_at__gte=since).order_by("created_at"):
    principal = User.objects.filter(school=s, role="SCHOOL_ADMIN").order_by("date_joined").first()
    print(s.created_at.strftime("%m-%d %H:%M"), str(s.pk)[:10], "| address ok", es._is_deliverable_email(s.email), domain(s.email),
          "| principal signed in", bool(principal and principal.last_login), "| outbox", outbox_state("school_created", s.email))

print("\n== school staff created in the last 30 days")
staff = User.objects.filter(school__isnull=False, role__in=["SCHOOL_ADMIN", "SUB_ADMIN", "TEACHER", "BURSAR", "LIBRARIAN"], date_joined__gte=since)
for u in staff.order_by("date_joined"):
    print(u.date_joined.strftime("%m-%d %H:%M"), u.role, "| school", str(u.school_id)[:10], "| address ok", es._is_deliverable_email(u.email),
          domain(u.email), "| active", u.is_active, "| signed in", bool(u.last_login), "| outbox", outbox_state("staff_account_created", u.email))

print("\n== what came back to the mailbox (last 30 days)")
try:
    box = imaplib.IMAP4_SSL("imap.gmail.com" if "gmail" in (host or "") else (host or "").replace("smtp.", "imap."), 993,
                            ssl_context=ssl.create_default_context())
    box.login(account["email"], et.clean_password(account["password"]))
    day = (now - timedelta(days=30)).strftime("%d-%b-%Y")
    for folder in ('"[Gmail]/Sent Mail"', "INBOX"):
        typ, _ = box.select(folder, readonly=True)
        if typ != "OK":
            print(folder, "not available")
            continue
        typ, data = box.search(None, "SINCE", day)
        ids = data[0].split() if typ == "OK" else []
        print(folder, "messages since", day, ":", len(ids))
        if folder == "INBOX":
            typ, data = box.search(None, "SINCE", day, "FROM", "mailer-daemon")
            bounces = data[0].split() if typ == "OK" else []
            print("bounce notices:", len(bounces))
            for num in bounces[-25:]:
                typ, msg_data = box.fetch(num, "(RFC822)")
                msg = message_from_bytes(msg_data[0][1])
                subject = str(make_header(decode_header(msg.get("Subject", ""))))
                body = ""
                for part in msg.walk():
                    if part.get_content_type() in ("text/plain", "message/delivery-status"):
                        try:
                            body += part.get_payload(decode=True).decode("utf-8", "replace") if part.get_payload(decode=True) else str(part.get_payload())
                        except Exception:  # noqa: BLE001
                            pass
                codes = sorted(set(re.findall(r"\b[45]\d\d[ -][45]\.\d{1,3}\.\d{1,3}\b", body)))
                reason = next((ln.strip() for ln in body.splitlines() if re.search(r"(blocked|limit|quota|rejected|spam|not found|does not exist|unusual)", ln, re.I)), "")
                print(" ", msg.get("Date", "")[:22], "|", mask(subject)[:60], "|", codes[:3], "|", mask(reason)[:140])
        else:
            per_day = {}
            for num in ids[-400:]:
                typ, msg_data = box.fetch(num, "(BODY.PEEK[HEADER.FIELDS (DATE)])")
                raw = msg_data[0][1].decode("utf-8", "replace")
                m = re.search(r"\d{1,2} \w{3} \d{4}", raw)
                if m:
                    per_day[m.group(0)] = per_day.get(m.group(0), 0) + 1
            print("sent per day:", per_day)
    box.logout()
except Exception as exc:  # noqa: BLE001
    print("mailbox could not be read:", mask(exc))
