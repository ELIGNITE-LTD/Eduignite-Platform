import type { Db } from '../db/connection';
import { badRequest, forbidden } from '../http/drf';
import type { Ctx, Router } from '../http/server';
import { json, str, uuidIn, uuidOut, type Row } from '../serializers/common';
import { gradeLetter } from './people';
import { classPupils, periodAverage, pupilMarks } from './results';

const all = <T>(db: Db, sql: string, ...args: unknown[]) => db.prepare(sql).all(...args) as T[];
const one = <T>(db: Db, sql: string, ...args: unknown[]) => db.prepare(sql).get(...args) as T | undefined;
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const REMARKS: Array<[number, string]> = [[80, 'Excellent'], [70, 'Very Good'], [60, 'Good'], [50, 'Average'], [40, 'Poor']];

type Config = { max: number; pass: number; coeffs: boolean; rank: boolean; sub: boolean; avg: boolean; att: boolean; promo: boolean };
function loadConfig(db: Db, schoolId: string): Config {
  const s = one<Row>(db, 'SELECT assessment_config FROM school_settings WHERE school_id = ?', schoolId);
  const c = json<Record<string, unknown>>(s?.assessment_config, {});
  const max = Number(c.max_score) > 0 ? Number(c.max_score) : 20;
  return {
    max, pass: Number(c.pass_mark) > 0 ? Number(c.pass_mark) : 10, coeffs: c.use_coefficients !== false, rank: c.show_rank !== false,
    sub: c.show_subject_position !== false, avg: c.show_class_average !== false, att: c.show_attendance !== false, promo: c.show_promotion !== false,
  };
}
const letter = (cfg: Config, score: number) => gradeLetter((score * 20) / cfg.max);
const remark = (cfg: Config, score: number) => REMARKS.find(([p]) => (score / cfg.max) * 100 >= p)?.[1] ?? 'Very Poor';
function principalRemark(cfg: Config, average: number): string {
  const a = (average * 20) / cfg.max;
  if (a >= 16) return 'Brilliant performance. You are a model student.';
  if (a >= 14) return 'Keep up the excellent performance and continue working hard for greater success.';
  if (a >= 12) return 'Impressive work this term. Keep aiming higher.';
  if (a >= 10) return 'A satisfactory term. More effort will bring even better results.';
  return 'Results are below expectation. Serious effort is required next term.';
}

function schoolPayload(db: Db, schoolId: string): Row {
  const s = one<Row>(db, 'SELECT * FROM schools WHERE id = ?', schoolId) ?? {};
  const settings = one<Row>(db, 'SELECT academic_year FROM school_settings WHERE school_id = ?', schoolId);
  return {
    id: str(s.id), name: str(s.name), short_name: str(s.short_name), motto: str(s.motto), logo: str(s.logo), region: str(s.region), division: str(s.division), department: str(s.division),
    sub_division: str(s.sub_division), location: str(s.location), address: str(s.address), postal_code: str(s.postal_code), phone: str(s.phone), email: str(s.email),
    matricule: str(s.matricule), principal: str(s.principal), academic_year: str(settings?.academic_year),
  };
}

function studentPayload(db: Db, s: Row): Row {
  const klass = s.school_class_id ? one<Row>(db, 'SELECT * FROM school_classes WHERE id = ?', s.school_class_id) : undefined;
  const master = klass?.class_master_id ? one<Row>(db, 'SELECT name FROM users WHERE id = ?', klass.class_master_id) : undefined;
  const name = str(klass?.name) || str(s.student_class);
  return {
    id: uuidOut(s.id), name: str(s.name), admission_number: str(s.admission_number), matricule: str(s.matricule), class: name, student_class: name, class_name: name,
    school_class: klass ? { id: uuidOut(klass.id), name: str(klass.name), cycle: str(klass.cycle), cycle_label: '', sub_school_name: '' } : null,
    cycle: str(klass?.cycle), cycle_label: '', class_master: str(master?.name), class_teacher: str(master?.name), level: str(s.class_level), section: str(s.section),
    gender: str(s.gender), sex: str(s.gender), date_of_birth: str(s.date_of_birth), place_of_birth: str(s.place_of_birth), admission_date: str(s.admission_date),
    guardian_name: str(s.guardian_name), guardian_phone: str(s.guardian_phone), avatar: '', photo: '', school: schoolPayload(db, String(s.school_id)),
  };
}

function attendance(db: Db, s: Row, seqs: Row[]): Row {
  const dates = seqs.flatMap((q) => [q.start_date, q.end_date]).filter(Boolean).map(String).sort();
  const lo = dates[0] ?? '0000-01-01'; const hi = dates[dates.length - 1] ?? '9999-12-31';
  const rows = all<Row>(db, `SELECT r.status, COUNT(*) AS n FROM attendance_attendancerecord r JOIN attendance_attendancesession a ON a.id = r.session_id WHERE r.student_id = ? AND a.date BETWEEN ? AND ? GROUP BY r.status`, s.id, lo, hi);
  const n = (k: string) => Number(rows.find((r) => String(r.status).toLowerCase() === k)?.n ?? 0);
  const present = n('present'); const absent = n('absent'); const excused = n('excused'); const late = n('late');
  return { present, present_days: present, days_present: present, absent, absent_days: absent, days_absent: absent, unjustified_absences: absent, excused, excused_days: excused, justified_absences: excused, late, late_coming: late, warning: '', reprimand: '', suspension_days: '', conduct_remark: '' };
}

/** Per-subject average over the sequences, plus rank and class mean among the class (port of _subject_positions / _subject_class_averages). */
function subjectStats(db: Db, cohort: Row[], seqIds: string[]) {
  const per = new Map<string, Map<string, number[]>>();
  if (seqIds.length && cohort.length) {
    const marks = all<Row>(db, `SELECT student_id, subject_id, score FROM grades_grade WHERE sequence_id IN (${seqIds.map(() => '?').join(',')}) AND student_id IN (${cohort.map(() => '?').join(',')})`, ...seqIds, ...cohort.map((c) => c.id));
    for (const m of marks) {
      const sub = per.get(String(m.subject_id)) ?? new Map<string, number[]>();
      const list = sub.get(String(m.student_id)) ?? []; list.push(Number(m.score)); sub.set(String(m.student_id), list); per.set(String(m.subject_id), sub);
    }
  }
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  return {
    position: (subject: string, student: string): number | null => {
      const sub = per.get(subject); if (!sub) return null;
      const entries = [...sub.entries()].map(([id, xs]) => [id, avg(xs)] as const).sort((a, b) => b[1] - a[1]);
      const i = entries.findIndex(([id]) => id === student);
      return i < 0 ? null : i + 1;
    },
    classAverage: (subject: string): number | null => {
      const sub = per.get(subject); if (!sub) return null;
      return round2(avg([...sub.values()].map(avg)));
    },
  };
}

function build(db: Db, s: Row, seqs: Row[], label: string, term: number | null, year: string, isSequence: boolean): Row {
  const cfg = loadConfig(db, String(s.school_id));
  const seqIds = seqs.map((q) => String(q.id));
  const klass = s.school_class_id ? one<Row>(db, 'SELECT name FROM school_classes WHERE id = ?', s.school_class_id) : undefined;
  const className = str(klass?.name) || str(s.student_class);
  const cohort = classPupils(db, String(s.school_id), className);
  const stats = subjectStats(db, cohort, seqIds);

  const bySubject = new Map<string, { row: Row; scores: number[]; coefficient: number }>();
  const marks = all<Row>(db, `SELECT g.*, sub.name AS subject_name, sub.code AS subject_code, sub.coefficient AS coefficient, u.name AS teacher_name, q.name AS sequence_name FROM grades_grade g
    JOIN grades_subject sub ON sub.id = g.subject_id JOIN grades_sequence q ON q.id = g.sequence_id LEFT JOIN users u ON u.id = g.teacher_id
    WHERE g.student_id = ? AND g.sequence_id IN (${seqIds.map(() => '?').join(',') || "''"}) AND (g.school_class_id = ? OR g.class_name_snapshot = ?) ORDER BY sub.name, q.name`, s.id, ...seqIds, s.school_class_id ?? '', className);
  for (const m of marks) {
    const id = String(m.subject_id);
    const coefficient = cfg.coeffs ? Number(m.coefficient) : 1;
    const b = bySubject.get(id) ?? { row: { subject_id: uuidOut(m.subject_id), subject_name: str(m.subject_name), subject_code: str(m.subject_code), teacher_name: str(m.teacher_name), coefficient, sequence_scores: [] as Row[], comment: '' }, scores: [], coefficient };
    b.scores.push(Number(m.score));
    (b.row.sequence_scores as Row[]).push({ sequence_id: uuidOut(m.sequence_id), sequence_name: str(m.sequence_name), score: Number(m.score), evaluation_label: '', evaluation_label_fr: '' });
    bySubject.set(id, b);
  }
  let totalScore = 0; let totalCoeff = 0;
  const grades = [...bySubject.entries()].map(([id, b]) => {
    const score = isSequence ? b.scores[0] : round2(b.scores.reduce((a, c) => a + c, 0) / b.scores.length);
    totalScore += score * b.coefficient; totalCoeff += b.coefficient;
    return {
      ...b.row, score, ...(isSequence ? {} : { average: score }), grade_letter: letter(cfg, score), grade_label: letter(cfg, score), grade_label_fr: '', remark: remark(cfg, score),
      total: round2(score * b.coefficient), position: cfg.rank && cfg.sub ? stats.position(id, String(s.id)) : null, class_average: cfg.avg ? stats.classAverage(id) : null,
    } as Row;
  });
  const average = totalCoeff > 0 ? round2(totalScore / totalCoeff) : 0;
  const coeffs = cfg.coeffs;
  const avgs = cohort.map((c) => periodAverage(pupilMarks(db, c, seqIds, coeffs))).filter((a) => a > 0);
  const rank = cfg.rank && average > 0 ? cohort.filter((c) => periodAverage(pupilMarks(db, c, seqIds, coeffs)) > average).length + 1 : null;
  const sp = studentPayload(db, s);
  const settings = one<Row>(db, 'SELECT honour_roll_threshold FROM school_settings WHERE school_id = ?', s.school_id);
  const threshold = Number(settings?.honour_roll_threshold) > 0 ? Number(settings?.honour_roll_threshold) * cfg.max / 20 : 16 * cfg.max / 20;
  const honour = average >= threshold;
  const school = schoolPayload(db, String(s.school_id));
  const principal = principalRemark(cfg, average);
  const passed = average >= cfg.pass;
  const data: Row = {
    school, student: sp,
    sequence: isSequence ? { name: label, academic_year: year, term } : { name: label, academic_year: year, term, type: 'TERM', sequences: seqs.map((q) => ({ id: uuidOut(q.id), name: str(q.name), term: Number(q.term), academic_year: str(q.academic_year) })) },
    grades, average, rank, total_students: cohort.length,
    promotion_status: passed ? 'Promoted' : 'Requires Review', attendance: cfg.att ? attendance(db, s, seqs) : {}, honour_roll: honour, honor_roll: honour,
    class_average: avgs.length && cfg.avg ? round2(avgs.reduce((a, b) => a + b, 0) / avgs.length) : '', min_average: avgs.length && cfg.avg ? round2(Math.min(...avgs)) : '', max_average: avgs.length && cfg.avg ? round2(Math.max(...avgs)) : '',
    success_rate: avgs.length && cfg.avg ? Math.round((avgs.filter((a) => a >= cfg.pass).length / avgs.length) * 100) : '',
    grading_style: 'numeric', max_score: cfg.max, pass_mark: cfg.pass, show_rank: cfg.rank, use_coefficients: cfg.coeffs, show_average: true, average_label: average ? letter(cfg, average) : '', average_label_fr: '',
    assessment_mode: 'sequence', total_marks: round2(totalScore), total_coefficient: totalCoeff, academic_year: year, term_number: term, class_name: sp.class_name, section: sp.section,
    education_category: str(one<Row>(db, 'SELECT education_category FROM schools WHERE id = ?', s.school_id)?.education_category), layout: 'secondary', branding: { color: '', language: '' },
    promotion_decision: null, show_coefficients: cfg.coeffs, show_subject_position: cfg.sub, show_class_average: cfg.avg, show_attendance: cfg.att, show_conduct: true, show_promotion: cfg.promo,
    teacher_comment: '', headmaster_comment: isSequence ? '' : principal,
    signatures: { class_teacher: { name: sp.class_teacher, signature: '' }, headmaster: { name: school.principal, signature: '' }, parent: { name: sp.guardian_name, signature: '' } },
    verify_url: '', qr_code: '',
  };
  if (!isSequence) {
    Object.assign(data, { class_position: rank, enrollment: cohort.length, cycle: sp.cycle, cycle_label: '', class_master: sp.class_master, conduct: 'Excellent', conduct_summary: '', principal_remark: principal, is_promoted: null, period_type: 'term' });
    if (term === 3) data.promotion_decision = passed ? 'promoted' : 'repeat';
  }
  if (!cfg.promo) { data.promotion_status = ''; data.promotion_decision = null; }
  return data;
}

function reportCard({ db, user, query }: Ctx) {
  if (!user) return forbidden();
  if (user.role === 'TEACHER') return forbidden('Teachers cannot generate report cards.');
  const studentId = query.get('student_id');
  const sequenceId = query.get('sequence_id');
  const termRaw = query.get('term');
  const year = query.get('academic_year') ?? '';
  if (!studentId || (!sequenceId && !(termRaw && year))) return badRequest({ error: 'Provide student_id with either sequence_id, or term and academic_year.' });
  const s = one<Row>(db, 'SELECT * FROM students_student WHERE id = ?', uuidIn(studentId));
  if (!s) return { status: 404, body: { error: 'Student not found.' } };
  if (!['SCHOOL_ADMIN', 'SUB_ADMIN'].includes(String(user.role)) || s.school_id !== user.school_id) {
    return forbidden(['STUDENT', 'PARENT'].includes(String(user.role)) ? 'This report card has not been published by the school admin yet.' : 'You can only view report cards in your school.');
  }
  if (sequenceId) {
    const q = one<Row>(db, 'SELECT * FROM grades_sequence WHERE id = ?', uuidIn(sequenceId));
    if (!q) return { status: 404, body: { error: 'Sequence not found.' } };
    if (q.school_id !== s.school_id) return forbidden("You can only view report cards in the student's school.");
    return { status: 200, body: build(db, s, [q], str(q.name), Number(q.term), str(q.academic_year), true) };
  }
  const term = Number(termRaw);
  if (![1, 2, 3].includes(term)) return badRequest({ term: ['Term must be 1, 2, or 3.'] });
  const exists = one<Row>(db, 'SELECT id FROM grades_sequence WHERE school_id = ? AND term = ? AND academic_year = ?', s.school_id, term, year);
  if (!exists) return { status: 404, body: { error: 'No sequences found for this term and academic year.' } };
  const seqs = term === 3
    ? all<Row>(db, 'SELECT * FROM grades_sequence WHERE school_id = ? AND academic_year = ? ORDER BY term, name', s.school_id, year)
    : all<Row>(db, 'SELECT * FROM grades_sequence WHERE school_id = ? AND term = ? AND academic_year = ? ORDER BY name', s.school_id, term, year);
  return { status: 200, body: build(db, s, seqs, term === 3 ? 'Third Term Report' : `Term ${term} Report`, term, year, false) };
}

export function registerReportCard(router: Router): void {
  router.get('/grades/grades/report_card/', reportCard);
}
