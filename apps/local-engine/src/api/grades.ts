import type { Db } from '../db/connection';
import { insertRow, nowStamp } from '../db/rows';
import { badRequest, forbidden, notFound } from '../http/drf';
import type { Ctx, Router } from '../http/server';
import { json, str, uuidIn, type Row } from '../serializers/common';
import { serializeGrade } from './people';

const one = <T>(db: Db, sql: string, ...args: unknown[]) => db.prepare(sql).get(...args) as T | undefined;
const ADMINS = ['SCHOOL_ADMIN', 'SUB_ADMIN'];

/** The top of the mark scale: the school's own setting, 20 as in Cameroon schools when it has none. */
export function maxScore(db: Db, schoolId: string): number {
  const settings = one<Row>(db, 'SELECT assessment_config FROM school_settings WHERE school_id = ?', schoolId);
  const config = json<Record<string, unknown>>(settings?.assessment_config, {});
  const m = Number(config.max_score);
  return Number.isFinite(m) && m > 0 ? m : 20;
}

/** May this teacher give marks for this class subject? Port of _teacher_can_grade_class_subject. */
function teacherMayGrade(db: Db, user: Row, cs: Row): boolean {
  const klass = one<Row>(db, 'SELECT * FROM school_classes WHERE id = ?', cs.school_class_id);
  const basic = (one<Row>(db, 'SELECT education_category FROM schools WHERE id = ?', user.school_id)?.education_category) === 'basic';
  if (basic && klass?.class_master_id === user.id) return true;
  if (cs.teacher_id) return cs.teacher_id === user.id;
  const subject = one<Row>(db, 'SELECT teacher_id FROM grades_subject WHERE id = ?', cs.subject_id);
  return subject?.teacher_id === user.id;
}

function saveMark(db: Db, user: Row, seq: Row, row: { student: string; subject: string; score: number; comment: unknown; klass: Row | undefined }): Row {
  const existing = one<Row>(db, 'SELECT * FROM grades_grade WHERE student_id = ? AND subject_id = ? AND sequence_id = ?', row.student, row.subject, seq.id);
  if (existing) {
    db.prepare('UPDATE grades_grade SET score = ?, comment = ?, teacher_id = ?, modified = ? WHERE id = ?').run(row.score, row.comment ? String(row.comment) : null, user.id, nowStamp(), existing.id);
    return one<Row>(db, 'SELECT * FROM grades_grade WHERE id = ?', existing.id) as Row;
  }
  const created = insertRow(db, 'grades_grade', {
    school_id: user.school_id, school_class_id: row.klass?.id ?? null, student_id: row.student, subject_id: row.subject, sequence_id: seq.id, teacher_id: user.id,
    score: row.score, comment: row.comment ? String(row.comment) : null, class_name_snapshot: str(row.klass?.name),
  });
  return one<Row>(db, 'SELECT * FROM grades_grade WHERE id = ?', created.id) as Row;
}

function bulkCreate(ctx: Ctx) {
  const { db, user, body } = ctx;
  if (user?.role !== 'TEACHER') return forbidden('Only teachers can create grades.');
  const seq = one<Row>(db, 'SELECT * FROM grades_sequence WHERE id = ?', uuidIn(body?.sequence_id));
  if (!seq) return badRequest({ sequence_id: 'Selected sequence was not found.' });
  if (seq.school_id !== user.school_id) return badRequest({ sequence_id: 'Selected sequence does not belong to your school.' });
  const grades: any[] = Array.isArray(body?.grades) ? body.grades : [];
  if (!grades.length) return badRequest({ grades: 'At least one grade is required.' });
  let cs: Row | undefined;
  if (body?.class_subject_id) {
    cs = one<Row>(db, 'SELECT * FROM grades_classsubject WHERE id = ? AND school_class_id IN (SELECT id FROM school_classes WHERE school_id = ?)', uuidIn(body.class_subject_id), user.school_id);
    if (!cs) return badRequest({ class_subject_id: 'Selected class subject was not found in your school.' });
    if (!teacherMayGrade(db, user as Row, cs)) return badRequest({ class_subject_id: 'You can only submit marks for class subjects assigned to you.' });
  }
  const top = maxScore(db, String(user.school_id));
  const label = String(top);
  const rows: Array<{ student: string; subject: string; score: number; comment: unknown; klass: Row | undefined }> = [];
  for (const [i0, raw] of grades.entries()) {
    const n = i0 + 1;
    if (!raw?.student) return badRequest({ grades: `Row ${n}: student is required.` });
    const subject = uuidIn(raw.subject || (cs ? cs.subject_id : ''));
    if (!subject) return badRequest({ grades: `Row ${n}: subject is required.` });
    if (raw.sequence && uuidIn(raw.sequence) !== String(seq.id)) return badRequest({ grades: `Row ${n}: all marks must belong to the selected sequence.` });
    const score = Number(raw.score);
    if (raw.score === null || raw.score === '' || Number.isNaN(score)) return badRequest({ grades: `Row ${n}: mark must be a number between 0 and ${label}.` });
    if (score < 0 || score > top) return badRequest({ grades: `Row ${n}: mark must be between 0 and ${label}.` });
    const student = one<Row>(db, 'SELECT * FROM students_student WHERE id = ? AND school_id = ?', uuidIn(raw.student), user.school_id);
    if (!student) return badRequest({ grades: `Row ${n}: student was not found in your school.` });
    if (!one(db, 'SELECT 1 FROM grades_subject WHERE id = ? AND school_id = ?', subject, user.school_id)) return badRequest({ grades: `Row ${n}: subject was not found in your school.` });
    const klass = student.school_class_id ? one<Row>(db, 'SELECT * FROM school_classes WHERE id = ?', student.school_class_id) : undefined;
    rows.push({ student: String(student.id), subject, score, comment: raw.comment, klass });
  }
  const saved: Row[] = [];
  db.transaction(() => { for (const r of rows) saved.push(saveMark(db, user as Row, seq, r)); })();
  return { status: 201, body: saved.map((g) => serializeGrade(db, g)) };
}

function validateSequence(db: Db, schoolId: string, body: any, partial: boolean) {
  const out: Record<string, unknown> = {};
  for (const f of ['name', 'academic_year', 'start_date', 'end_date']) {
    if (body && f in body) out[f] = String(body[f]).trim();
    else if (!partial) return { error: { [f]: 'This field is required.' } };
  }
  if (body && 'term' in body) {
    const t = Number(body.term);
    if (![1, 2, 3].includes(t)) return { error: { term: `"${body.term}" is not a valid choice.` } };
    out.term = t;
  } else if (!partial) return { error: { term: 'This field is required.' } };
  if (body && 'is_active' in body) out.is_active = body.is_active ? 1 : 0;
  if (body && 'marks_deadline' in body) out.marks_deadline = body.marks_deadline || null;
  if (out.start_date && out.end_date && String(out.end_date) < String(out.start_date)) return { error: { end_date: 'End date must be on or after the start date.' } };
  void db; void schoolId;
  return { values: out };
}

export function registerGrades(router: Router): void {
  router.post('/grades/grades/bulk_create/', bulkCreate);

  router.post('/grades/sequences/', ({ db, user, body }) => {
    if (!ADMINS.includes(String(user?.role))) return forbidden('Only school administrators can create sequences.');
    const v = validateSequence(db, String(user?.school_id), body, false);
    if (v.error) return badRequest(v.error);
    const row = insertRow(db, 'grades_sequence', { ...v.values, school_id: user?.school_id });
    const seq = one<Row>(db, 'SELECT * FROM grades_sequence WHERE id = ?', row.id) as Row;
    return { status: 201, body: { academic_year: str(seq.academic_year), end_date: str(seq.end_date), id: row.id && String(row.id).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5'), is_active: Boolean(seq.is_active), marks_deadline: seq.marks_deadline ?? null, name: str(seq.name), school: str(seq.school_id), start_date: str(seq.start_date), term: Number(seq.term) } };
  });

  router.patch('/grades/sequences/{id}/', ({ db, user, body, params }) => {
    if (!ADMINS.includes(String(user?.role))) return forbidden('Only school administrators can change sequences.');
    const seq = one<Row>(db, 'SELECT * FROM grades_sequence WHERE id = ? AND school_id = ?', uuidIn(params.id), user?.school_id);
    if (!seq) return notFound();
    const v = validateSequence(db, String(user?.school_id), body, true);
    if (v.error) return badRequest(v.error);
    const cols = Object.keys(v.values ?? {});
    if (cols.length) db.prepare(`UPDATE grades_sequence SET ${cols.map((c) => `"${c}" = ?`).join(', ')}, updated_at = ? WHERE id = ?`).run(...cols.map((c) => (v.values as Record<string, never>)[c]), nowStamp(), seq.id);
    const after = one<Row>(db, 'SELECT * FROM grades_sequence WHERE id = ?', seq.id) as Row;
    return { status: 200, body: { academic_year: str(after.academic_year), end_date: str(after.end_date), id: params.id, is_active: Boolean(after.is_active), marks_deadline: after.marks_deadline ?? null, name: str(after.name), school: str(after.school_id), start_date: str(after.start_date), term: Number(after.term) } };
  });

  router.delete('/grades/grades/{id}/', ({ db, user, params }) => {
    if (user?.role !== 'TEACHER' && !ADMINS.includes(String(user?.role))) return forbidden();
    const g = one<Row>(db, 'SELECT * FROM grades_grade WHERE id = ? AND school_id = ?', uuidIn(params.id), user?.school_id);
    if (!g) return notFound();
    db.prepare('DELETE FROM grades_grade WHERE id = ?').run(g.id);
    return { status: 204 };
  });
}
