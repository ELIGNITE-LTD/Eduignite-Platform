import type { Db } from '../db/connection';
import { badRequest, forbidden } from '../http/drf';
import type { Ctx, Router } from '../http/server';
import { json, str, uuidIn, uuidOut, type Row } from '../serializers/common';
import { maxScore } from './grades';
import { passMark } from './grade-sheet';

const all = <T>(db: Db, sql: string, ...args: unknown[]) => db.prepare(sql).all(...args) as T[];
const one = <T>(db: Db, sql: string, ...args: unknown[]) => db.prepare(sql).get(...args) as T | undefined;
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const STAFF = ['SCHOOL_ADMIN', 'SUB_ADMIN', 'TEACHER'];

/** The chosen sequence, else the active one when it has marks, else the latest with marks (port of _active_or_latest_sequence). */
export function activeOrLatestSequence(db: Db, schoolId: string, wanted?: string | null): Row | undefined | 'missing' {
  if (wanted) return one<Row>(db, 'SELECT * FROM grades_sequence WHERE id = ? AND school_id = ?', uuidIn(wanted), schoolId) ?? 'missing';
  const hasMarks = (id: unknown) => !!one<Row>(db, 'SELECT 1 AS x FROM grades_grade WHERE sequence_id = ? LIMIT 1', id);
  const active = one<Row>(db, 'SELECT * FROM grades_sequence WHERE school_id = ? AND is_active = 1 ORDER BY academic_year DESC, term, name LIMIT 1', schoolId);
  if (active && hasMarks(active.id)) return active;
  const latest = one<Row>(db, 'SELECT * FROM grades_sequence WHERE school_id = ? AND id IN (SELECT sequence_id FROM grades_grade) ORDER BY academic_year DESC, term DESC, name DESC LIMIT 1', schoolId);
  return latest ?? active ?? one<Row>(db, 'SELECT * FROM grades_sequence WHERE school_id = ? ORDER BY academic_year DESC, term DESC, name DESC LIMIT 1', schoolId);
}

function classStatistics({ db, user, query }: Ctx) {
  if (!user || !STAFF.includes(String(user.role))) return forbidden('Only school staff can view class statistics.');
  if (!user.school_id) return forbidden('Your account is not linked to a school.');
  const schoolId = String(user.school_id);
  const teacher = user.role === 'TEACHER';
  const sequence = activeOrLatestSequence(db, schoolId, query.get('sequence_id'));
  if (sequence === 'missing') return badRequest({ sequence_id: 'Selected sequence was not found in your school.' });
  const settings = one<Row>(db, 'SELECT assessment_config FROM school_settings WHERE school_id = ?', schoolId);
  const useCoeffs = json<Record<string, unknown>>(settings?.assessment_config, {}).use_coefficients !== false;
  const max = maxScore(db, schoolId); const pass = passMark(db, schoolId);

  const taught = teacher ? new Set(all<Row>(db, `SELECT DISTINCT c.id FROM school_classes c LEFT JOIN grades_classsubject cs ON cs.school_class_id = c.id WHERE c.school_id = ? AND (cs.teacher_id = ? OR c.class_master_id = ?)`, schoolId, user.id, user.id).map((r) => String(r.id))) : null;
  const classes = all<Row>(db, `SELECT c.*, s.name AS sub_name FROM school_classes c LEFT JOIN sub_schools s ON s.id = c.sub_school_id WHERE c.school_id = ? ORDER BY s.name, c.name`, schoolId).filter((c) => !taught || taught.has(String(c.id)));

  const rows = classes.map((c) => {
    const students = all<Row>(db, 'SELECT * FROM students_student WHERE school_id = ? AND (school_class_id = ? OR student_class = ?)', schoolId, c.id, c.name);
    const links = all<Row>(db, 'SELECT cs.teacher_id, s.teacher_id AS subject_teacher FROM grades_classsubject cs JOIN grades_subject s ON s.id = cs.subject_id WHERE cs.school_class_id = ?', c.id);
    const teachers = new Set<string>();
    for (const l of links) { if (l.teacher_id) teachers.add(String(l.teacher_id)); if (l.subject_teacher) teachers.add(String(l.subject_teacher)); }
    if (c.class_master_id) teachers.add(String(c.class_master_id));
    const averages: number[] = []; let entered = 0; const subjectIds = new Set<string>();
    for (const s of students) {
      const marks = sequence ? all<Row>(db, `SELECT g.score, g.subject_id, g.teacher_id, sub.coefficient FROM grades_grade g JOIN grades_subject sub ON sub.id = g.subject_id
        WHERE g.student_id = ? AND g.sequence_id = ? AND (g.school_class_id = ? OR g.class_name_snapshot = ?)${teacher ? ' AND (g.teacher_id = ? OR sub.teacher_id = ?)' : ''}`,
      ...[s.id, sequence.id, c.id, c.name, ...(teacher ? [user.id, user.id] : [])]) : [];
      entered += marks.length;
      let w = 0; let t = 0;
      for (const m of marks) { subjectIds.add(String(m.subject_id)); if (m.teacher_id) teachers.add(String(m.teacher_id)); const k = useCoeffs ? Number(m.coefficient || 1) : 1; w += Number(m.score) * k; t += k; }
      if (t > 0) averages.push(round2(w / t));
    }
    const classAverage = averages.length ? round2(averages.reduce((a, b) => a + b, 0) / averages.length) : 0;
    const subjects = links.length || subjectIds.size;
    const expected = students.length * Math.max(subjects, 1);
    const passCount = averages.filter((a) => a >= pass).length;
    const passRate = averages.length ? Math.round((passCount / averages.length) * 100) : 0;
    const completion = expected ? Math.round((entered / expected) * 100) : 0;
    return {
      id: uuidOut(c.id), name: str(c.name), sub_school_id: c.sub_school_id ? uuidOut(c.sub_school_id) : null, sub_school_name: c.sub_school_id ? str(c.sub_name) : 'Main School',
      students: students.length, student_count: students.length, teachers: teachers.size, teacher_count: teachers.size, average_mark: classAverage, averageMark: classAverage,
      performance: Math.round((classAverage / max) * 100), pass_rate: passRate, passRate, completion_rate: completion, completionRate: completion, marks_entered: entered, marksEntered: entered,
      graded_students: averages.length, subjects,
    };
  });
  const graded = rows.filter((r) => r.graded_students);
  return {
    status: 200,
    body: {
      sequence: sequence ? { id: uuidOut(sequence.id), name: str(sequence.name), academic_year: str(sequence.academic_year), term: Number(sequence.term), is_active: Boolean(sequence.is_active) } : null,
      classes: rows,
      totals: { students: rows.reduce((a, r) => a + r.students, 0), teachers: rows.reduce((a, r) => a + r.teachers, 0), marks_entered: rows.reduce((a, r) => a + r.marks_entered, 0), average_mark: graded.length ? round2(graded.reduce((a, r) => a + r.average_mark, 0) / graded.length) : 0 },
      scale: { min: 0, max, pass_mark: pass, system: 'Cameroon secondary education' },
    },
  };
}

function periodStatistics({ db, user, query }: Ctx) {
  if (!user || !['SCHOOL_ADMIN', 'SUB_ADMIN'].includes(String(user.role))) return forbidden('Only the principal and delegated school administrators can view term statistics.');
  if (!user.school_id) return forbidden('Your account is not linked to a school.');
  const schoolId = String(user.school_id);
  let scope = 'SEQUENCE'; let sequences: Row[] = []; let term: number | null = null; let year: string | null = null;
  const seqId = query.get('sequence_id');
  if (seqId) {
    const q = one<Row>(db, 'SELECT * FROM grades_sequence WHERE id = ? AND school_id = ?', uuidIn(seqId), schoolId);
    if (!q) return badRequest({ sequence_id: 'Selected sequence was not found in your school.' });
    sequences = [q]; term = Number(q.term); year = str(q.academic_year);
  } else if (query.get('term') && query.get('academic_year')) {
    scope = 'TERM'; term = Number(query.get('term')); year = String(query.get('academic_year')).trim();
    if (![1, 2, 3].includes(term)) return badRequest({ term: 'Term must be 1, 2, or 3.' });
    sequences = all<Row>(db, 'SELECT * FROM grades_sequence WHERE school_id = ? AND academic_year = ? AND term = ? ORDER BY name', schoolId, year, term);
    if (!sequences.length) return badRequest({ term: 'No sequences have been configured for this term and academic year.' });
  } else {
    const q = activeOrLatestSequence(db, schoolId);
    if (q && q !== 'missing') { sequences = [q]; term = Number(q.term); year = str(q.academic_year); }
    else year = str(one<Row>(db, 'SELECT academic_year FROM school_settings WHERE school_id = ?', schoolId)?.academic_year);
  }
  const max = maxScore(db, schoolId); const pass = passMark(db, schoolId);
  const settings = one<Row>(db, 'SELECT assessment_config FROM school_settings WHERE school_id = ?', schoolId);
  const useCoeffs = json<Record<string, unknown>>(settings?.assessment_config, {}).use_coefficients !== false;

  const classId = query.get('class_id') ?? query.get('school_class');
  const subId = query.get('sub_school_id');
  let selected: Row | undefined;
  if (classId) {
    selected = one<Row>(db, 'SELECT * FROM school_classes WHERE id = ? AND school_id = ?', uuidIn(classId), schoolId);
    if (!selected) return badRequest({ class_id: 'Selected class was not found in this school.' });
  }
  let students = all<Row>(db, `SELECT s.*, c.name AS cname, c.sub_school_id AS csub, ss.name AS ssname FROM students_student s LEFT JOIN school_classes c ON c.id = s.school_class_id LEFT JOIN sub_schools ss ON ss.id = c.sub_school_id
    WHERE s.school_id = ? ORDER BY c.name, s.name, s.admission_number`, schoolId);
  if (selected) students = students.filter((s) => s.school_class_id === selected!.id || s.student_class === selected!.name);
  else if (subId) students = students.filter((s) => s.csub === uuidIn(subId));

  const period = (list: Row[]) => ({ scope, academic_year: year, term, sequence: scope === 'SEQUENCE' && list.length ? list[0] : null, sequences: list });
  const seqPayload = sequences.map((q) => ({ id: uuidOut(q.id), name: str(q.name), term: Number(q.term), academic_year: str(q.academic_year), is_active: Boolean(q.is_active) }));
  const scale = `0-${max}`;
  if (!sequences.length) {
    return { status: 200, body: { period: period([]), summary: { total_students: students.length, ranked_students: 0, school_average: 0, pass_rate: 0, pass_count: 0, fail_count: 0, scale }, top_students: [], bottom_students: [], classes: [], sub_schools: [] } };
  }
  const ids = sequences.map((q) => String(q.id));
  type Group = { name: string; averages: number[]; students: number; passes: number };
  const rows: Row[] = []; const classGroups = new Map<string, Group>(); const subGroups = new Map<string, Group>();
  const add = (m: Map<string, Group>, key: string, name: string, avg: number) => {
    const g = m.get(key) ?? { name, averages: [], students: 0, passes: 0 };
    g.averages.push(avg); g.students += 1; g.passes += avg >= pass ? 1 : 0; m.set(key, g);
  };
  for (const s of students) {
    const className = str(s.cname) || str(s.student_class) || 'Unassigned';
    const marks = all<Row>(db, `SELECT g.score, sub.coefficient FROM grades_grade g JOIN grades_subject sub ON sub.id = g.subject_id
      WHERE g.student_id = ? AND g.sequence_id IN (${ids.map(() => '?').join(',')}) AND (g.school_class_id = ? OR g.class_name_snapshot = ?)`, s.id, ...ids, s.school_class_id ?? '', className);
    let w = 0; let t = 0;
    for (const m of marks) { const k = useCoeffs ? Number(m.coefficient || 1) : 1; w += Number(m.score) * k; t += k; }
    if (t <= 0) continue;
    const average = round2(w / t);
    const subName = s.csub ? str(s.ssname) : 'Main School';
    rows.push({ student_id: uuidOut(s.id), student_name: str(s.name), matricule: str(s.matricule), admission_number: str(s.admission_number), class_id: s.school_class_id ? uuidOut(s.school_class_id) : null, class_name: className,
      sub_school_id: s.csub ? uuidOut(s.csub) : null, sub_school_name: subName, average, marks_entered: marks.length, status: average >= pass ? 'PASSED' : 'FAILED' });
    add(classGroups, String(s.school_class_id ?? className), className, average);
    add(subGroups, String(s.csub ?? subName), subName, average);
  }
  const ranked = [...rows].sort((a, b) => Number(b.average) - Number(a.average));
  let lastAvg: number | null = null; let lastRank = 0;
  ranked.forEach((r, i) => { if (lastAvg === null || r.average !== lastAvg) { lastRank = i + 1; lastAvg = Number(r.average); } r.rank = lastRank; });
  const passCount = ranked.filter((r) => Number(r.average) >= pass).length;
  const schoolAverage = rows.length ? round2(rows.reduce((a, r) => a + Number(r.average), 0) / rows.length) : 0;
  const summarize = (g: Group) => ({ name: g.name, students: g.students, ranked_students: g.averages.length, average: round2(g.averages.reduce((a, b) => a + b, 0) / g.averages.length), pass_rate: Math.round((g.passes / g.averages.length) * 100) });
  const byAverage = (a: { average: number }, b: { average: number }) => b.average - a.average;
  return {
    status: 200,
    body: {
      period: period(seqPayload),
      summary: { total_students: students.length, ranked_students: ranked.length, school_average: schoolAverage, pass_rate: ranked.length ? Math.round((passCount / ranked.length) * 100) : 0, pass_count: passCount, fail_count: ranked.length - passCount, scale },
      top_students: ranked.slice(0, 10), bottom_students: ranked.slice(-10).reverse(),
      classes: [...classGroups.values()].map(summarize).sort(byAverage), sub_schools: [...subGroups.values()].map(summarize).sort(byAverage),
    },
  };
}

export function registerStatistics(router: Router): void {
  router.get('/grades/grades/class_statistics/', classStatistics);
  router.get('/grades/grades/period-statistics/', periodStatistics);
}
