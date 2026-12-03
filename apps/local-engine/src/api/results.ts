import type { Db } from '../db/connection';
import { badRequest, forbidden } from '../http/drf';
import type { Ctx, Router } from '../http/server';
import { json, str, uuidIn, uuidOut, type Row } from '../serializers/common';

const all = <T>(db: Db, sql: string, ...args: unknown[]) => db.prepare(sql).all(...args) as T[];
const one = <T>(db: Db, sql: string, ...args: unknown[]) => db.prepare(sql).get(...args) as T | undefined;
const STAFF = ['SCHOOL_ADMIN', 'SUB_ADMIN', 'TEACHER'];
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

function useCoefficients(db: Db, schoolId: string): boolean {
  const s = one<Row>(db, 'SELECT assessment_config FROM school_settings WHERE school_id = ?', schoolId);
  return json<Record<string, unknown>>(s?.assessment_config, {}).use_coefficients !== false;
}

type Mark = { subject_id: string; score: number; coefficient: number };

/** Marks of a pupil in the given sequences, scoped to the pupil's class as in the cloud (class id or class name snapshot). */
export function pupilMarks(db: Db, student: Row, sequenceIds: string[], coeffs: boolean): Mark[] {
  if (!sequenceIds.length) return [];
  const klass = student.school_class_id ? one<Row>(db, 'SELECT name FROM school_classes WHERE id = ?', student.school_class_id) : undefined;
  const name = str(klass?.name) || str(student.student_class);
  const marks = all<Row>(db, `SELECT g.subject_id, g.score, s.coefficient FROM grades_grade g JOIN grades_subject s ON s.id = g.subject_id
    WHERE g.student_id = ? AND g.sequence_id IN (${sequenceIds.map(() => '?').join(',')}) AND (g.school_class_id = ? OR g.class_name_snapshot = ?)`,
  student.id, ...sequenceIds, student.school_class_id ?? '', name);
  return marks.map((m) => ({ subject_id: String(m.subject_id), score: Number(m.score), coefficient: coeffs ? Number(m.coefficient) : 1 }));
}

/** Weighted average: each subject's marks averaged over the period, then weighted by coefficient (port of calculate_period_average). */
export function periodAverage(marks: Mark[]): number {
  const by = new Map<string, { sum: number; n: number; c: number }>();
  for (const m of marks) {
    const b = by.get(m.subject_id) ?? { sum: 0, n: 0, c: m.coefficient };
    b.sum += m.score; b.n += 1; by.set(m.subject_id, b);
  }
  let weighted = 0; let total = 0;
  for (const b of by.values()) { weighted += (b.sum / b.n) * b.c; total += b.c; }
  return total === 0 ? 0 : round2(weighted / total);
}

export function classPupils(db: Db, schoolId: string, className: string): Row[] {
  return all<Row>(db, `SELECT * FROM students_student WHERE school_id = ? AND (student_class = ? OR school_class_id IN (SELECT id FROM school_classes WHERE school_id = ? AND name = ?)) ORDER BY name`, schoolId, className, schoolId, className);
}

/** Pupils' averages and ranks (equal averages share a rank; no marks means no rank). */
export function rankedAverages(db: Db, schoolId: string, className: string, sequenceIds: string[]) {
  const coeffs = useCoefficients(db, schoolId);
  const rows = classPupils(db, schoolId, className).map((s) => ({ s, avg: periodAverage(pupilMarks(db, s, sequenceIds, coeffs)) }));
  return rows.map((r) => ({ ...r, rank: r.avg === 0 ? null : rows.filter((o) => o.avg > r.avg).length + 1 }));
}

function teacherClassSubjects(db: Db, user: Row, className: string): Set<string> | null {
  const rows = all<Row>(db, `SELECT cs.subject_id FROM grades_classsubject cs JOIN school_classes c ON c.id = cs.school_class_id JOIN grades_subject s ON s.id = cs.subject_id
    WHERE c.school_id = ? AND c.name = ? AND (cs.teacher_id = ? OR (cs.teacher_id IS NULL AND s.teacher_id = ?))`, user.school_id, className, user.id, user.id);
  const basic = one<Row>(db, 'SELECT education_category FROM schools WHERE id = ?', user.school_id)?.education_category === 'basic';
  const master = one<Row>(db, 'SELECT id FROM school_classes WHERE school_id = ? AND name = ? AND class_master_id = ?', user.school_id, className, user.id);
  if (basic && master) return new Set(all<Row>(db, 'SELECT cs.subject_id FROM grades_classsubject cs JOIN school_classes c ON c.id = cs.school_class_id WHERE c.id = ?', master.id).map((r) => String(r.subject_id)));
  if (!rows.length && !master) return null;
  return new Set(rows.map((r) => String(r.subject_id)));
}

function classResults({ db, user, query }: Ctx) {
  const className = query.get('class_name');
  const sequenceId = query.get('sequence_id');
  const term = query.get('term');
  const year = query.get('academic_year');
  const subjectId = query.get('subject_id');
  if (!className || (!sequenceId && !(term && year))) return badRequest({ error: 'Provide class_name with either sequence_id, or term and academic_year.' });
  if (!user || !STAFF.includes(String(user.role))) return forbidden('Only school staff can view class results.');
  const schoolId = String(user.school_id);

  let sequences: Row[];
  if (sequenceId) {
    const s = one<Row>(db, 'SELECT * FROM grades_sequence WHERE id = ?', uuidIn(sequenceId));
    if (!s) return { status: 404, body: { error: 'Sequence not found.' } };
    if (s.school_id !== user.school_id) return forbidden('You can only view class results in your school.');
    sequences = [s];
  } else {
    const t = Number(term);
    if (![1, 2, 3].includes(t)) return badRequest({ term: ['Term must be 1, 2, or 3.'] });
    sequences = all<Row>(db, 'SELECT * FROM grades_sequence WHERE school_id = ? AND term = ? AND academic_year = ? ORDER BY name', schoolId, t, year);
    if (!sequences.length) return { status: 404, body: { error: 'No sequences found for this term and academic year.' } };
  }
  const ids = sequences.map((s) => String(s.id));

  if (user.role === 'TEACHER') {
    let allowed = teacherClassSubjects(db, user as Row, className);
    if (!allowed) return forbidden('You can only view class results for classes you teach.');
    if (subjectId) allowed = new Set([...allowed].filter((v) => v === uuidIn(subjectId)));
    if (!allowed.size) return { status: 200, body: [] };
    const coeffs = useCoefficients(db, schoolId);
    const out: Row[] = [];
    for (const s of classPupils(db, schoolId, className)) {
      const marks = pupilMarks(db, s, ids, coeffs).filter((m) => allowed!.has(m.subject_id));
      if (!marks.length) continue;
      out.push(entry(db, s, periodAverage(marks), null, true));
    }
    return { status: 200, body: out };
  }
  return { status: 200, body: rankedAverages(db, schoolId, className, ids).map((r) => entry(db, r.s, r.avg, r.rank, false)) };
}

function entry(db: Db, s: Row, avg: number, rank: number | null, limited: boolean): Row {
  const klass = s.school_class_id ? one<Row>(db, 'SELECT name FROM school_classes WHERE id = ?', s.school_class_id) : undefined;
  return { student_id: uuidOut(s.id), student_name: str(s.name), admission_number: str(s.admission_number), class_name: str(klass?.name) || str(s.student_class), average: avg, rank, teacher_limited: limited };
}

export function registerResults(router: Router): void {
  router.get('/grades/grades/class_results/', classResults);
}
