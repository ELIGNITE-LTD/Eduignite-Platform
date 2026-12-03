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

export function registerStatistics(router: Router): void {
  router.get('/grades/grades/class_statistics/', classStatistics);
}
