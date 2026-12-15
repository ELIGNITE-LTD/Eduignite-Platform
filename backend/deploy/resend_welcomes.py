"""Send the welcome email again to schools and school staff who never acted on it (studio-server stages
resend-welcomes-preview / resend-welcomes). Runs inside the live web container; set DRY = False to send.

Who gets it (created in the last DAYS days, account active, never signed in):
  * a school, at its official address, when its principal has never signed in (the onboarding dossier + activation guide);
  * a vice principal, teacher, bursar or librarian at their own address (their staff welcome);
  * a principal at their own address, when it differs from the school's.
Skipped: placeholder, reserved (example.*, .test, .invalid...) and mistyped addresses, and anyone already sent one in the last
24 hours, so running it twice never sends twice. Each email is rebuilt by the normal builder (school language), stored in the
outbox and sent at once through the chosen route; one that fails stays in the outbox and is retried every 10 minutes.
Prints no names and no addresses.
"""

from collections import Counter
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.utils import timezone

from apps.platform import email_outbox, runtime_config
from apps.platform.models import FailedEmail
from apps.platform.tasks import resend_failed_emails
from apps.schools.models import School
from core import email_service as es

DRY = globals().get("DRY", True)
DAYS = int(globals().get("DAYS", 45))

RESERVED_DOMAINS = ("example.com", "example.org", "example.net")
RESERVED_ENDINGS = (".test", ".invalid", ".localhost", ".example", ".local")
TYPOS = {"gmal.com", "gmial.com", "gamil.com", "gmai.com", "gmil.com", "gmali.com", "gmaill.com", "gmeil.com", "gnail.com", "gmsil.com",
         "gmail.co", "gmail.cm", "gmail.con", "gmail.cmo", "gmail.om", "gmail.comm", "gmail.coom", "gmail.fr", "gmail.cim", "gmail.vom",
         "yaho.com", "yahooo.com", "yaoo.com", "yhoo.com", "yahou.com", "yahoo.co", "yahoo.con", "yahoo.cm", "yahoo.om", "yaho.fr",
         "yahooo.fr", "yahoo.f", "hotmial.com", "hotmai.com", "hotmal.com", "hotmil.com", "hotmail.co", "hotmail.con", "outlok.com",
         "outloo.com", "outlook.co", "outlook.con", "oulook.com"}

now = timezone.now()
since = now - timedelta(days=DAYS)
User = get_user_model()
skipped = Counter()
chosen = []  # (kind, builder, label)


def usable(addr):
    value = (addr or "").strip().lower()
    if not es._is_deliverable_email(value):
        return False
    domain = value.rsplit("@", 1)[1]
    if domain in TYPOS or domain in RESERVED_DOMAINS or domain.endswith(RESERVED_ENDINGS):
        return False
    return not any(domain.endswith("." + d) for d in RESERVED_DOMAINS)


def sent_lately(event, addr):
    return FailedEmail.objects.filter(event=event, to_email__iexact=addr, created_at__gte=now - timedelta(hours=24)).exists()


for school in School.objects.filter(created_at__gte=since).order_by("created_at"):
    principal = User.objects.filter(school=school, role="SCHOOL_ADMIN").order_by("date_joined").first()
    if principal is not None and principal.last_login:
        skipped["school: principal already signed in"] += 1
    elif not usable(school.email):
        skipped["school: no usable address"] += 1
    elif sent_lately("school_created", school.email):
        skipped["school: sent in the last 24 hours"] += 1
    else:
        chosen.append(("school", (lambda s=school, p=principal: es.send_school_onboarding_email(s, p)),
                       f"school {school.pk} created {school.created_at:%m-%d}"))

staff = (User.objects.filter(school__isnull=False, role__in=["SCHOOL_ADMIN", "SUB_ADMIN", "TEACHER", "BURSAR", "LIBRARIAN"],
                             date_joined__gte=since, is_active=True, last_login__isnull=True)
         .exclude(is_drafted=True).select_related("school").order_by("date_joined"))
for user in staff:
    if user.role == "SCHOOL_ADMIN" and (user.email or "").strip().lower() == (user.school.email or "").strip().lower():
        skipped["principal: same address as the school"] += 1
    elif not usable(user.email):
        skipped[f"{user.role.lower()}: no usable address"] += 1
    elif sent_lately("staff_account_created", user.email):
        skipped[f"{user.role.lower()}: sent in the last 24 hours"] += 1
    else:
        chosen.append(("staff", (lambda u=user: es.send_staff_account_email(u)),
                       f"{user.role.lower()} of {user.school_id} created {user.date_joined:%m-%d}"))

print("route:", runtime_config.email_provider(), "| schools and staff created in the last", DAYS, "days")
print("will send:" if not DRY else "would send:", len(chosen))
for _, _, label in chosen:
    print("  ", label)
print("skipped:", dict(skipped))

if not DRY and chosen:
    built = []
    token = es.CAPTURE.set(built)
    try:
        for _, build, _ in chosen:
            build()
    finally:
        es.CAPTURE.reset(token)
    for kw in built:
        email_outbox.keep(
            event=kw["event"], to_email=kw["to_email"], to_name=kw.get("to_name", ""), subject=kw["subject"], html=kw["html"],
            text=kw.get("text", ""), sender_name=kw.get("sender_name", ""), reply_to_email=kw.get("reply_to_email"),
            sender_email=kw.get("sender_email"), headers=kw.get("headers"), attachments=kw.get("attachments") or [],
            reason="Sent again: the welcome email was never acted on.",
        )
    print("rebuilt:", len(built))
    print("sent now:", resend_failed_emails())
    print("outbox:", email_outbox.counts())
