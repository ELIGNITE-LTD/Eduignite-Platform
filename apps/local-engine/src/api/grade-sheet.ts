import type { Db } from '../db/connection';
import { badRequest, forbidden } from '../http/drf';
import type { Ctx, Router } from '../http/server';
import { json, iso, str, uuidIn, uuidOut, type Row } from '../serializers/common';
import { gradeLetter } from './people';
import { maxScore } from './grades';

const all = <T>(db: Db, sql: string, ...args: unknown[]) => db.prepare(sql).all(...args) as T[];
const one = <T>(db: Db, sql: string, ...args: unknown[]) => db.prepare(sql).get(...args) as T | undefined;
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const TERM_LABEL: Record<number, string> = { 1: 'First Term', 2: 'Second Term', 3: 'Third Term' };

/** The pass mark of the school: its own setting, 10 as in Cameroon schools when it has none. */
export function passMark(db: Db, schoolId: string): number {
  const settings = one<Row>(db, 'SELECT assessment_config FROM school_settings WHERE school_id = ?', schoolId);
  const config = json<Record<string, unknown>>(settings?.assessment_config, {});
  const p = Number(config.pass_mark);
  return Number.isFinite(p) && p > 0 ? p : 10;
}

/** Class subjects a teacher may enter marks for (port of _teacher_class_subject_links; a class master of a basic school gets every subject of the class). */
function teacherLinks(db: Db, user: Row): Row[] {
  const basic = one<Row>(db, 'SELECT education_category FROM schools WHERE id = ?', user.school_id)?.education_category === 'basic';
  return all<Row>(db, `
    SELECT cs.* FROM grades_classsubject cs
    JOIN school_classes c ON c.id = cs.school_class_id
    JOIN grades_subject s ON s.id = cs.subject_id
    WHERE c.school_id = ? AND (cs.teacher_id = ? OR (cs.teacher_id IS NULL AND s.teacher_id = ?) OR (? = 1 AND c.class_master_id = ?))
    ORDER BY c.name, s.name`, user.school_id, user.id, user.id, basic ? 1 : 0, user.id);
}

function serializeLink(db: Db, cs: Row): Row {
  const klass = one<Row>(db, 'SELECT * FROM school_classes WHERE id = ?', cs.school_class_id) ?? {};
  const sub = klass.sub_school_id ? one<Row>(db, 'SELECT id, name FROM sub_schools WHERE id = ?', klass.sub_school_id) : undefined;
  const subject = one<Row>(db, 'SELECT * FROM grades_subject WHERE id = ?', cs.subject_id) ?? {};
  return {
    id: uuidOut(cs.id), class_id: uuidOut(cs.school_class_id), class_name: str(klass.name), sub_school_id: sub ? uuidOut(sub.id) : null, sub_school_name: sub ? str(sub.name) : 'Main School',
    subject_id: uuidOut(cs.subject_id), subject_name: str(subject.name), subject_code: str(subject.code), coefficient: num(subject.coefficient), type: str(cs.type),
  };
}

function serializeSequences(db: Db, schoolId: string): Row[] {
  return all<Row>(db, 'SELECT * FROM grades_sequence WHERE school_id = ? ORDER BY academic_year DESC, term ASC, name ASC', schoolId).map((s) => ({
    id: uuidOut(s.id), name: str(s.name), academic_year: str(s.academic_year), term: Number(s.term), term_label: TERM_LABEL[Number(s.term)] ?? `Term ${s.term}`,
    start_date: s.start_date ?? null, end_date: s.end_date ?? null, is_active: Boolean(s.is_active), marks_deadline: s.marks_deadline ?? null,
  }));
}

function serializeTerms(sequences: Row[]): Row[] {
  const terms = new Map<number, { label: string; count: number; years: Set<string>; active: boolean }>();
  for (const s of sequences) {
    const t = terms.get(Number(s.term)) ?? { label: String(s.term_label), count: 0, years: new Set<string>(), active: false };
    t.count += 1; t.years.add(String(s.academic_year)); t.active = t.active || Boolean(s.is_active);
    terms.set(Number(s.term), t);
  }
  return [...terms.keys()].sort().map((k) => {
    const t = terms.get(k)!;
    return { term: k, label: t.label, sequence_count: t.count, academic_years: [...t.years].sort().reverse(), is_active: t.active };
  });
}

function sheetStudents(db: Db, cs: Row, seq: Row | undefined, top: number): Row[] {
  const klass = one<Row>(db, 'SELECT * FROM school_classes WHERE id = ?', cs.school_class_id) ?? {};
  const students = all<Row>(db, `SELECT * FROM students_student WHERE school_id = ? AND (school_class_id = ? OR student_class = ?) ORDER BY name, admission_number`, klass.school_id, cs.school_class_id, klass.name);
  const marks = new Map<string, Row>();
  if (seq) {
    for (const g of all<Row>(db, 'SELECT * FROM grades_grade WHERE subject_id = ? AND sequence_id = ? AND school_id = ? AND (school_class_id = ? OR class_name_snapshot = ?)', cs.subject_id, seq.id, klass.school_id, cs.school_class_id, klass.name)) {
      marks.set(String(g.student_id), g);
    }
  }
  const sub = klass.sub_school_id ? one<Row>(db, 'SELECT name FROM sub_schools WHERE id = ?', klass.sub_school_id) : undefined;
  return students.map((s, i) => {
    const g = marks.get(String(s.id));
    const score = g ? num(g.score) : null;
    return {
      index: i + 1, id: uuidOut(s.id), name: str(s.name), matricule: str(s.matricule), admission_number: str(s.admission_number), class_name: str(klass.name) || str(s.student_class),
      sub_school_name: sub ? str(sub.name) : 'Main School',
      grade: g ? { id: uuidOut(g.id), score, comment: '', grade_letter: gradeLetter(num(score) * 20 / top), modified: iso(g.modified) } : null,
      status: g ? 'entered' : 'pending',
    };
  });
}

function teacherGradeSheet({ db, user, query }: Ctx) {
  if (user?.role !== 'TEACHER') return forbidden('Only teachers can access the mark entry sheet.');
  if (!user.school_id) return forbidden('Your teacher account is not linked to a school.');
  const schoolId = String(user.school_id);
  const links = teacherLinks(db, user as Row);
  const sequences = serializeSequences(db, schoolId);
  const terms = serializeTerms(sequences);
  const classes: Row[] = [];
  const byClass = new Map<string, Row>();
  for (const cs of links) {
    const key = String(uuidOut(cs.school_class_id));
    const link = serializeLink(db, cs);
    if (!byClass.has(key)) {
      const group = { id: key, name: link.class_name, sub_school_id: link.sub_school_id, sub_school_name: link.sub_school_name, subjects: [] as Row[] };
      byClass.set(key, group); classes.push(group);
    }
    (byClass.get(key)!.subjects as Row[]).push(link);
  }

  let selected: Row | undefined;
  const wanted = query.get('class_subject_id');
  if (wanted) {
    selected = links.find((cs) => String(cs.id) === uuidIn(wanted));
    if (!selected) return forbidden('You can only enter marks for assigned class subjects.');
  } else selected = links[0];

  let selectedTerm: number | null = null;
  const requestedTerm = query.get('term');
  if (requestedTerm) {
    selectedTerm = Number(requestedTerm);
    if (![1, 2, 3].includes(selectedTerm)) return badRequest({ term: 'Selected term must be 1, 2, or 3.' });
  }
  const termSequences = sequences.filter((s) => selectedTerm === null || s.term === selectedTerm);
  let seq: Row | undefined;
  const wantedSeq = query.get('sequence_id');
  if (wantedSeq) {
    const candidate = one<Row>(db, 'SELECT * FROM grades_sequence WHERE id = ? AND school_id = ?', uuidIn(wantedSeq), schoolId);
    if (!candidate) return badRequest({ sequence_id: 'Selected sequence was not found in your school.' });
    if (selectedTerm === null || Number(candidate.term) === selectedTerm) seq = candidate;
  }
  if (!seq && termSequences.length) {
    const active = termSequences.find((s) => s.is_active);
    seq = one<Row>(db, 'SELECT * FROM grades_sequence WHERE id = ? AND school_id = ?', uuidIn((active ?? termSequences[0]).id), schoolId);
  }
  if (seq) selectedTerm = Number(seq.term);
  else if (selectedTerm === null && terms.length) selectedTerm = Number((terms.find((t) => t.is_active) ?? terms[0]).term);

  const top = maxScore(db, schoolId);
  const students = selected ? sheetStudents(db, selected, seq, top) : [];
  return {
    status: 200,
    body: {
      classes, terms, sequences,
      selected_class_subject_id: selected ? uuidOut(selected.id) : null,
      selected_term: selectedTerm,
      selected_sequence_id: seq ? uuidOut(seq.id) : null,
      selected: selected ? serializeLink(db, selected) : null,
      students,
      summary: { total_students: students.length, entered: students.filter((s) => s.status === 'entered').length, pending: students.filter((s) => s.status === 'pending').length },
      scale: { min: 0, max: top, pass_mark: passMark(db, schoolId), system: 'Cameroon secondary education', grading_style: 'numeric' },
    },
  };
}

export function registerGradeSheet(router: Router): void {
  router.get('/grades/grades/teacher_grade_sheet/', teacherGradeSheet);
}
