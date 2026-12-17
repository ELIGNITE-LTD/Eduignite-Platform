"""Server-rendered HTML of a report card, turned into a PDF by the view.

Same rules as the website card (``lib/cameroon-report-card.ts``):

* secondary schools get the official bilingual header: French on the left
  (with creation year, opening number and Matriculation No.), the school crest
  in the middle, English on the right (with Tel), then the school year;
* a subject row whose mark is below the pass mark (10/20 on the Cameroon scale)
  is red, and so are the general average and the position when the average is
  below it; exactly the pass mark keeps the normal style;
* the attendance section is printed only when attendance was really recorded
  for the period;
* the resumption date is printed at the bottom of the card;
* colours come from the school's Document Settings (defaults when never set).
"""
from datetime import date
from decimal import Decimal, InvalidOperation

from django.utils.html import escape

REGIONS = {
    # stored value: (English, French with its article)
    'adamaoua': ('ADAMAWA', "DE L'ADAMAOUA"),
    'centre': ('CENTRE', 'DU CENTRE'),
    'est': ('EAST', "DE L'EST"),
    'extrême-nord': ('FAR NORTH', "DE L'EXTRÊME-NORD"),
    'extreme-nord': ('FAR NORTH', "DE L'EXTRÊME-NORD"),
    'littoral': ('LITTORAL', 'DU LITTORAL'),
    'nord': ('NORTH', 'DU NORD'),
    'nord-ouest': ('NORTH WEST', 'DU NORD-OUEST'),
    'ouest': ('WEST', "DE L'OUEST"),
    'sud': ('SOUTH', 'DU SUD'),
    'sud-ouest': ('SOUTH WEST', 'DU SUD-OUEST'),
}

FAIL_RED = '#b91c1c'
FAIL_BG = '#fde8e8'


def _num(value):
    if value in (None, ''):
        return None
    try:
        return Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None


def is_failing(value, pass_mark):
    """True when a numeric mark is strictly below the pass mark. Blank is not failing."""
    number = _num(value)
    return number is not None and pass_mark is not None and number < pass_mark


def _e(value):
    return escape('' if value is None else str(value))


def _year(value):
    return str(value or '').replace('-', '/')


def official_header_html(school, academic_year):
    """Bilingual secondary header laid out like the official Cameroon template."""
    region_key = str(school.get('region') or '').strip().lower()
    region_en, region_fr = REGIONS.get(region_key, (str(school.get('region') or '').upper(), f"DE {str(school.get('region') or '').upper()}"))
    division = str(school.get('division') or school.get('department') or '').strip().upper()
    name = str(school.get('name') or '').upper()
    name_fr = str(school.get('name_fr') or '').upper() or name
    dash = "<div class='dash'>-----------------</div>"
    fr_lines = [
        "<b>RÉPUBLIQUE DU CAMEROUN</b>", "<i>Paix - Travail - Patrie</i>", dash,
        "<b>MINISTÈRE DES ENSEIGNEMENTS SECONDAIRES</b>",
    ]
    en_lines = [
        "<b>REPUBLIC OF CAMEROON</b>", "<i>Peace - Work - Fatherland</i>", dash,
        "<b>MINISTRY OF SECONDARY EDUCATION</b>",
    ]
    if region_en:
        fr_lines += [dash, f"<b>DÉLÉGATION RÉGIONALE {_e(region_fr)}</b>"]
        en_lines += [dash, f"<b>REGIONAL DELEGATION FOR THE {_e(region_en)}</b>"]
    if division:
        fr_lines += [dash, f"<b>DÉLÉGATION DÉPARTEMENTALE DE {_e(division)}</b>"]
        en_lines += [dash, f"<b>DIVISIONAL DELEGATION OF {_e(division)}</b>"]
    fr_lines += [dash, f"<div class='sname'>{_e(name_fr)}</div>"]
    en_lines += [dash, f"<div class='sname'>{_e(name)}</div>"]
    facts = []
    if school.get('founded_year'):
        facts.append(f"<div><b>CREATION:</b> <i>{_e(school.get('founded_year'))}</i></div>")
    if school.get('opening_number'):
        facts.append(f"<div><b>OPENING:</b> <i>{_e(school.get('opening_number'))}</i></div>")
    if school.get('matriculation_number'):
        facts.append(f"<div><b>MATRICULATION No.:</b> <i>{_e(school.get('matriculation_number'))}</i></div>")
    tel = f"<div class='facts'><div><b>TEL:</b> <i>{_e(school.get('phone'))}</i></div></div>" if school.get('phone') else ''
    logo = school.get('logo') or ''
    crest = f"<img src='{_e(logo)}' alt='' />" if logo else ''
    return f"""
    <div class='oh'>
      <div class='col'>{''.join(fr_lines)}<div class='facts'>{''.join(facts)}</div></div>
      <div class='crest'>{crest}</div>
      <div class='col'>{''.join(en_lines)}{tel}</div>
    </div>
    <div class='year'>SCHOOL YEAR {_e(_year(academic_year))}</div>
    <div class='ref'>REF No: ______________________________</div>
    <div class='rule'></div>"""


def build_report_card_pdf_html(data, query_params=None):
    query_params = query_params or {}
    school = data.get('school') or {}
    student = data.get('student') or {}
    sequence = data.get('sequence') or {}
    style = data.get('document_style') or {}
    colors = style.get('colors') or {}
    if style.get('customized'):
        primary = colors.get('primary', '#4B2FD1')
        table_header = colors.get('table_header', primary)
        th_text = '#fff'
    else:
        # A school that never customised keeps the PDF exactly as it looked before.
        primary, table_header, th_text = '#4B2FD1', '#EDE9FB', '#4B2FD1'
    pass_mark = _num(data.get('pass_mark'))
    if pass_mark is None:
        pass_mark = Decimal('10')
    max_label = _num(data.get('max_score')) or Decimal('20')
    max_label = f'{max_label.normalize():f}'

    rows = []
    for g in data.get('grades') or []:
        has_marks = g.get('has_marks', True)
        score = g.get('score') if has_marks else None
        failing = has_marks and is_failing(score, pass_mark)
        rows.append(
            f"<tr class='{'fail' if failing else ''}'>"
            f"<td>{_e(g.get('subject_name', ''))}</td>"
            f"<td class='c'>{_e(g.get('coefficient', ''))}</td>"
            f"<td class='c'>{_e(score) if score is not None else '—'}</td>"
            f"<td class='c'>{_e(g.get('grade_letter', '') or '')}</td>"
            f"<td class='c'>{_e(g.get('total')) if g.get('total') is not None else ''}</td>"
            f"<td>{_e(g.get('teacher_name', ''))}</td>"
            f"<td>{_e(g.get('remark') or ('No mark recorded' if not has_marks else ''))}</td></tr>"
        )
    if sequence and sequence.get('type') != 'TERM':
        period = f"{_e(sequence.get('name', ''))} · Term {_e(sequence.get('term', ''))} · {_e(sequence.get('academic_year', ''))}"
    else:
        period = f"Term {_e(query_params.get('term', sequence.get('term', '')))} · {_e(query_params.get('academic_year', sequence.get('academic_year', '')))}"
    academic_year = sequence.get('academic_year') or data.get('academic_year') or query_params.get('academic_year', '')

    resumes = ''
    if data.get('resumption_date'):
        try:
            d = date.fromisoformat(str(data['resumption_date']))
            resumes = (
                "<div class='resume'><span>School resumes on · Reprise des cours</span>"
                f"<b>{d:%A} {d.day} {d:%B %Y}</b></div>"
            )
        except ValueError:
            resumes = ''

    attendance = data.get('attendance') or {}
    attendance_html = ''
    if data.get('attendance_recorded') and attendance:
        attendance_html = (
            "<div class='att'><b>Attendance</b>"
            f"<span>Days present: <b>{_e(attendance.get('present', 0))}</b></span>"
            f"<span>Days absent: <b>{_e(attendance.get('absent', 0))}</b></span>"
            f"<span>Excused: <b>{_e(attendance.get('excused', 0))}</b></span>"
            f"<span>Late: <b>{_e(attendance.get('late', 0))}</b></span></div>"
        )

    average = data.get('average')
    rank = data.get('rank')
    total_students = data.get('total_students')
    overall_fail = is_failing(average, pass_mark)
    fail_cls = " class='failv'" if overall_fail else ''
    secondary = (data.get('education_category') or '') != 'basic' and data.get('layout') not in ('primary', 'nursery')
    if secondary:
        header = official_header_html(school, academic_year)
        title = f"<p class='title'>Report Card — {period}</p>"
    else:
        header = (
            f"<div class='head'><h1>{_e(school.get('name', 'EduIgnite School'))}</h1>"
            f"<p>{_e(school.get('motto', '') or '')}</p></div>"
        )
        title = f"<p class='title'>Report Card — {period}</p>"

    return f"""<!doctype html><html><head><meta charset='utf-8'><style>
    body{{font-family:'Helvetica','Arial',sans-serif;color:#1d1b33;margin:28px;text-transform:uppercase;}}
    .oh{{display:grid;grid-template-columns:1fr 110px 1fr;gap:8px;text-align:center;font-size:9.5px;line-height:1.35}}
    .oh i{{font-weight:normal}}
    .oh .dash{{color:#555;line-height:1}}
    .oh .sname{{font-family:Georgia,'Times New Roman',serif;font-weight:bold;font-size:14px;margin-top:2px;color:{primary}}}
    .oh .facts{{text-align:left;margin-top:3px;font-size:9px}}
    .oh .crest img{{width:90px;height:90px;object-fit:contain;margin-top:14px}}
    .year{{text-align:center;font-weight:bold;font-size:15px;text-decoration:underline;margin:6px 0 4px;color:{primary}}}
    .ref{{font-size:8.5px;font-style:italic;color:#444}}
    .rule{{border-top:3px double #111;margin:4px 0 12px}}
    .head{{text-align:center;border-bottom:3px solid {primary};padding-bottom:10px;margin-bottom:10px;}}
    .head h1{{margin:0;font-size:20px;color:{primary};}}
    .head p{{margin:2px 0;font-size:11px;color:#555;}}
    .title{{text-align:center;font-weight:bold;font-size:12px;color:{primary};margin:0 0 10px}}
    .meta{{display:flex;justify-content:space-between;font-size:12px;margin-bottom:14px;}}
    .meta b{{color:{primary};}}
    table{{width:100%;border-collapse:collapse;font-size:11.5px;}}
    th,td{{border:1px solid #d8d0f0;padding:6px 8px;text-align:left;}}
    th{{background:{table_header};color:{th_text};}}
    td.c,th.c{{text-align:center;}}
    tr.fail td{{background:{FAIL_BG};color:{FAIL_RED};font-weight:bold;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
    .summary{{margin-top:16px;font-size:13px;}}
    .summary span{{display:inline-block;margin-right:24px;}}
    .summary b{{color:{primary};font-size:16px;}}
    .summary b.failv{{color:{FAIL_RED};}}
    .att{{margin-top:12px;font-size:11px;border:1px solid #d8d0f0;padding:8px 10px}}
    .att span{{display:inline-block;margin-left:18px}}
    .foot{{margin-top:26px;font-size:10px;color:#888;text-align:center;}}
    .resume{{margin:18px 0 0;padding:12px 16px;border:3px solid #b45309;border-radius:10px;background:#fef3c7;text-align:center;}}
    .resume span{{display:block;font-size:12px;font-weight:bold;letter-spacing:2px;color:#92400e;}}
    .resume b{{display:block;font-size:22px;color:#7c2d12;margin-top:2px;}}
    </style></head><body>
    {header}
    {title}
    <div class='meta'>
      <div><b>Student:</b> {_e(student.get('name', ''))}<br/><b>Class:</b> {_e(student.get('class_name', student.get('class', '')))}</div>
      <div style='text-align:right'><b>Admission №:</b> {_e(student.get('admission_number', ''))}<br/><b>Matricule:</b> {_e(student.get('matricule', ''))}</div>
    </div>
    <table>
      <tr><th>Subject</th><th class='c'>Coef</th><th class='c'>Score/{max_label}</th><th class='c'>Grade</th><th class='c'>Total</th><th>Teacher</th><th>Remark</th></tr>
      {''.join(rows)}
    </table>
    <div class='summary'>
      <span>Average: <b{fail_cls}>{_e(average) if average is not None else '—'}/{max_label}</b></span>
      <span>Rank: <b{fail_cls}>{_e(rank) if rank is not None else '—'}{f' / {_e(total_students)}' if total_students else ''}</b></span>
      <span>Status: <b>{_e(data.get('promotion_status', ''))}</b></span>
    </div>
    {attendance_html}
    {resumes}
    <div class='foot'>Generated by EduIgnite · This report card reflects officially published marks.</div>
    </body></html>"""
