import type { Db } from '../db/connection';
import { neutral, shapeOf } from '../contract';
import { badRequest, forbidden, pageParams, paginated } from '../http/drf';
import type { Ctx, Router } from '../http/server';
import { bool, dec, iso, str, strOrNull, uuidIn, uuidOut, type Row } from '../serializers/common';
import { schoolDetail } from '../serializers/school';
import { serializeStudent } from '../serializers/student';
import { serializeUser } from './lists';

const school = (ctx: Ctx) => String(ctx.user?.school_id ?? '');
const one = <T>(db: Db, sql: string, ...args: unknown[]) => db.prepare(sql).get(...args) as T | undefined;
const num = (db: Db, sql: string, ...args: unknown[]) => (db.prepare(sql).get(...args) as { n: number }).n;
const STAFF_ROLES = ['SCHOOL_ADMIN', 'SUB_ADMIN', 'TEACHER'];

/** Cameroon scale, the cloud's default: 16 and above A, 14 B, 12 C, 10 D, otherwise F. */
export function gradeLetter(score: number): string {
  return score >= 16 ? 'A' : score >= 14 ? 'B' : score >= 12 ? 'C' : score >= 10 ? 'D' : 'F';
}

export function serializeGrade(db: Db, g: Row): Row {
  const student = one<Row>(db, 'SELECT name, admission_number FROM students_student WHERE id = ?', g.student_id) ?? {};
  const subject = one<Row>(db, 'SELECT * FROM grades_subject WHERE id = ?', g.subject_id) ?? {};
  const seq = one<Row>(db, 'SELECT * FROM grades_sequence WHERE id = ?', g.sequence_id) ?? {};
  const klass = g.school_class_id ? one<Row>(db, 'SELECT name FROM school_classes WHERE id = ?', g.school_class_id) : undefined;
  const teacher = g.teacher_id ? one<Row>(db, 'SELECT name FROM users WHERE id = ?', g.teacher_id) : undefined;
  return {
    class_name_snapshot: str(g.class_name_snapshot), coefficient: dec(subject.coefficient) ?? '1.00', comment: strOrNull(g.comment), created: iso(g.created),
    grade_letter: gradeLetter(Number(g.score)), id: uuidOut(g.id), modified: iso(g.modified), school_class: uuidOut(g.school_class_id) ?? '', school_class_name: str(klass?.name),
    score: dec(g.score) ?? '0.00', sequence: uuidOut(g.sequence_id), sequence_name: str(seq.name), sequence_term: Number(seq.term ?? 0), student: uuidOut(g.student_id),
    student_admission: str(student.admission_number), student_name: str(student.name), subject: uuidOut(g.subject_id), subject_code: str(subject.code), subject_name: str(subject.name),
    teacher: uuidOut(g.teacher_id) ?? '', teacher_name: str(teacher?.name),
  };
}

export function serializeRecord(db: Db, r: Row): Row {
  const s = one<Row>(db, 'SELECT * FROM attendance_attendancesession WHERE id = ?', r.session_id) ?? {};
  const student = one<Row>(db, 'SELECT name, admission_number FROM students_student WHERE id = ?', r.student_id) ?? {};
  const teacher = s.teacher_id ? one<Row>(db, 'SELECT name FROM users WHERE id = ?', s.teacher_id) : undefined;
  return {
    created: iso(r.created), excuse_note: strOrNull(r.excuse_note), id: uuidOut(r.id), modified: iso(r.modified), notified_parent: bool(r.notified_parent), session: uuidOut(r.session_id),
    session_date: str(s.date), session_period: str(s.period), session_student_class: str(s.student_class), session_teacher_name: str(teacher?.name), session_type: str(s.session_type),
    status: str(r.status), student: uuidOut(r.student_id), student_admission: str(student.admission_number), student_name: str(student.name),
  };
}

export function serializeSession(db: Db, s: Row): Row {
  const records = db.prepare('SELECT * FROM attendance_attendancerecord WHERE session_id = ?').all(s.id) as Row[];
  const klass = s.school_class_id ? one<Row>(db, 'SELECT name FROM school_classes WHERE id = ?', s.school_class_id) : undefined;
  const teacher = s.teacher_id ? one<Row>(db, 'SELECT name FROM users WHERE id = ?', s.teacher_id) : undefined;
  return {
    client_ref: strOrNull(s.client_ref), created: iso(s.created), date: str(s.date), id: uuidOut(s.id), modified: iso(s.modified), notes: strOrNull(s.notes), period: str(s.period),
    records: records.map((r) => serializeRecord(db, r)), school: str(s.school_id), school_class: uuidOut(s.school_class_id) ?? '', school_class_name: str(klass?.name), session_type: str(s.session_type),
    student_class: str(s.student_class), subject: uuidOut(s.subject_id), teacher: uuidOut(s.teacher_id) ?? '', teacher_name: str(teacher?.name),
    total_absent: records.filter((r) => r.status === 'absent').length, total_present: records.filter((r) => r.status === 'present').length,
  };
}

function paged(ctx: Ctx, table: string, scopeSql: string, scopeArgs: unknown[], order: string, ser: (db: Db, r: Row) => Row) {
  const { size, offset } = pageParams(ctx);
  const total = num(ctx.db, `SELECT COUNT(*) AS n FROM "${table}" WHERE ${scopeSql}`, ...scopeArgs);
  const rows = ctx.db.prepare(`SELECT * FROM "${table}" WHERE ${scopeSql} ORDER BY ${order} LIMIT ? OFFSET ?`).all(...scopeArgs, size, offset) as Row[];
  return { status: 200, body: paginated(ctx, total, rows.map((r) => ser(ctx.db, r))) };
}

/** Port of the cloud's secondary setup checklist (apps/schools/secondary_setup.py, secondary_summary). */
function setupSummary(db: Db, schoolId: string): Row {
  const sch = one<Row>(db, 'SELECT * FROM schools WHERE id = ?', schoolId) ?? {};
  const sections = num(db, 'SELECT COUNT(*) AS n FROM sub_schools WHERE school_id = ?', schoolId);
  const classes = db.prepare('SELECT * FROM school_classes WHERE school_id = ? ORDER BY name').all(schoolId) as Row[];
  const links = db.prepare('SELECT * FROM grades_classsubject WHERE school_class_id IN (SELECT id FROM school_classes WHERE school_id = ?)').all(schoolId) as Row[];
  const feeClasses = new Set((db.prepare('SELECT DISTINCT school_class_id FROM fees_feestructure WHERE school_id = ? AND school_class_id IS NOT NULL').all(schoolId) as Row[]).map((r) => r.school_class_id));
  const rows = classes.map((c) => {
    const mine = links.filter((l) => l.school_class_id === c.id);
    const master = c.class_master_id ? one<Row>(db, 'SELECT name FROM users WHERE id = ?', c.class_master_id) : undefined;
    return {
      id: uuidOut(c.id), name: str(c.name), cycle: str(c.cycle), sub_school: uuidOut(c.sub_school_id), class_master: uuidOut(c.class_master_id), class_master_name: str(master?.name),
      subjects: mine.length, without_teacher: mine.filter((l) => !l.teacher_id).length, pupils: num(db, 'SELECT COUNT(*) AS n FROM students_student WHERE school_class_id = ?', c.id), has_fees: feeClasses.has(c.id),
    };
  });
  const pupils = rows.reduce((n, r) => n + r.pupils, 0);
  const unsectioned = sections ? rows.filter((r) => !r.sub_school) : [];
  const teachers = db.prepare("SELECT * FROM users WHERE school_id = ? AND role = 'TEACHER' ORDER BY name").all(schoolId) as Row[];
  const teacherRows = teachers.map((u) => {
    const mine = links.filter((l) => l.teacher_id === u.id);
    const mastered = classes.filter((c) => c.class_master_id === u.id).map((c) => str(c.name)).sort();
    return { id: uuidOut(u.id), name: str(u.name), subject_links: mine.length, classes: new Set(mine.map((l) => l.school_class_id)).size, class_master_of: mastered, assigned: Boolean(mine.length || mastered.length) };
  });
  const n = rows.length;
  const withSubjects = rows.filter((r) => r.subjects).length;
  const withMaster = rows.filter((r) => r.class_master).length;
  const withFees = rows.filter((r) => r.has_fees).length;
  const taught = links.filter((l) => l.teacher_id).length;
  const step = (key: string, done: boolean, count: number, total: number | null, extra: Record<string, unknown> = {}) => ({ key, done, count, total, ...extra });
  const steps = [
    step('sections', true, sections, null, { optional: sections === 0 }),
    step('classes', n > 0 && unsectioned.length === 0, n, null, { unsectioned: unsectioned.length }),
    step('subjects', n > 0 && withSubjects === n, withSubjects, n),
    step('teachers', links.length > 0 && taught === links.length, taught, links.length),
    step('class_masters', n > 0 && withMaster === n, withMaster, n),
    step('fees', n > 0 && withFees === n, withFees, n),
    step('pupils', pupils > 0, pupils, null),
  ];
  const next = steps.find((s) => !s.done)?.key ?? null;
  const cycle = (k: string) => rows.filter((r) => r.cycle === k).length;
  return {
    education_category: str(sch.education_category), steps, next_step: next, complete: next === null, classes: rows, teachers: teacherRows,
    unsectioned_classes: unsectioned.map((r) => ({ id: r.id, name: r.name })),
    counts: {
      sections, classes: n, first_cycle: cycle('first'), second_cycle: cycle('second'), subjects: new Set(links.map((l) => l.subject_id)).size, subject_links: links.length,
      teachers: teacherRows.length, teachers_assigned: teacherRows.filter((t) => t.assigned).length, teachers_unassigned: teacherRows.filter((t) => !t.assigned).length, pupils,
    },
  };
}

export function registerPeople(router: Router): void {
  router.get('/schools/schools/my_school/', ({ db, user }) => {
    const s = one<Row>(db, 'SELECT * FROM schools WHERE id = ?', user?.school_id);
    return s ? { status: 200, body: schoolDetail(db, s) } : { status: 404, body: { detail: 'Not found.' } };
  });

  router.get('/schools/hierarchy/secondary-setup-summary/', ({ db, user }) => ({ status: 200, body: setupSummary(db, String(user?.school_id)) }));

  // Students: summary numbers, honour roll, a class
  router.get('/students/students/registry_summary/', ({ db, user }) => {
    const s = String(user?.school_id);
    const profiles = num(db, 'SELECT COUNT(*) AS n FROM students_student WHERE school_id = ?', s);
    return {
      status: 200,
      body: {
        active_enrollment: profiles, honour_roll_count: num(db, 'SELECT COUNT(*) AS n FROM students_student WHERE school_id = ? AND is_on_honour_roll = 1', s),
        parent_accounts: num(db, "SELECT COUNT(*) AS n FROM users WHERE school_id = ? AND role = 'PARENT'", s),
        student_accounts: num(db, "SELECT COUNT(*) AS n FROM users WHERE school_id = ? AND role = 'STUDENT'", s), student_profiles: profiles,
        students_linked: num(db, 'SELECT COUNT(DISTINCT student_id) AS n FROM students_parentstudentlink WHERE student_id IN (SELECT id FROM students_student WHERE school_id = ?)', s),
      },
    };
  });
  router.get('/students/students/honour_roll/', ({ db, user }) => {
    const rows = db.prepare('SELECT * FROM students_student WHERE school_id = ? AND is_on_honour_roll = 1 ORDER BY name').all(user?.school_id) as Row[];
    return { status: 200, body: rows.map((r) => serializeStudent(db, r)) };
  });
  router.get('/students/students/class_list/', ({ db, user, query }) => {
    const name = query.get('class_name');
    if (!name) return { status: 400, body: { error: 'class_name query parameter is required.' } };
    if (!STAFF_ROLES.includes(String(user?.role))) return forbidden('Only school staff can view class lists.');
    const rows = db.prepare(`SELECT * FROM students_student WHERE school_id = ? AND (student_class = ? OR school_class_id IN (SELECT id FROM school_classes WHERE name = ? AND school_id = ?)) ORDER BY name`)
      .all(user?.school_id, name, name, user?.school_id) as Row[];
    return { status: 200, body: rows.map((r) => serializeStudent(db, r)) };
  });

  router.get('/users/by_school/', (ctx) => {
    const wanted = ctx.query.get('school_id');
    if (!wanted) return badRequest('school_id query parameter required');
    if (wanted !== school(ctx)) return forbidden();
    return paged(ctx, 'users', 'school_id = ?', [wanted], 'name', serializeUser);
  });

  // Attendance
  router.get('/attendance/sessions/', (ctx) => paged(ctx, 'attendance_attendancesession', 'school_id = ?', [school(ctx)], 'date DESC', serializeSession));
  router.get('/attendance/records/summary/', ({ db, user }) => {
    const s = String(user?.school_id);
    const count = (status: string) => num(db, 'SELECT COUNT(*) AS n FROM attendance_attendancerecord WHERE status = ? AND session_id IN (SELECT id FROM attendance_attendancesession WHERE school_id = ?)', status, s);
    const present = count('present'), absent = count('absent'), late = count('late'), excused = count('excused');
    const total = present + absent + late + excused;
    const today = new Date().toISOString().slice(0, 10);
    const todayRows = db.prepare('SELECT status FROM attendance_attendancerecord WHERE session_id IN (SELECT id FROM attendance_attendancesession WHERE school_id = ? AND date = ?)').all(s, today) as Row[];
    const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
    const classes = db.prepare('SELECT id, name FROM school_classes WHERE school_id = ? ORDER BY name').all(s) as Row[];
    return {
      status: 200,
      body: {
        absent, attendance_percentage: pct(present + late, total), excused, late, present,
        class_summary: classes.map((c) => {
          const q = (st: string) => num(db, 'SELECT COUNT(*) AS n FROM attendance_attendancerecord WHERE status = ? AND session_id IN (SELECT id FROM attendance_attendancesession WHERE school_class_id = ?)', st, c.id);
          const [p, a, l, e] = [q('present'), q('absent'), q('late'), q('excused')];
          return { absent: a, attendance_percentage: pct(p + l, p + a + l + e), class_id: uuidOut(c.id), class_name: str(c.name), excused: e, late: l, present: p, total: p + a + l + e };
        }),
        sessions_count: num(db, 'SELECT COUNT(*) AS n FROM attendance_attendancesession WHERE school_id = ?', s),
        students_tracked: num(db, 'SELECT COUNT(DISTINCT student_id) AS n FROM attendance_attendancerecord WHERE session_id IN (SELECT id FROM attendance_attendancesession WHERE school_id = ?)', s),
        today_absent: todayRows.filter((r) => r.status === 'absent').length, today_total: todayRows.length, total_records: total,
      },
    };
  });
  router.get('/attendance/records/', (ctx) => paged(ctx, 'attendance_attendancerecord', 'session_id IN (SELECT id FROM attendance_attendancesession WHERE school_id = ?)', [school(ctx)], 'created DESC', serializeRecord));

  // Marks
  router.get('/grades/sequences/', (ctx) => paged(ctx, 'grades_sequence', 'school_id = ?', [school(ctx)], 'academic_year DESC, term, name', (_db, s) => ({
    academic_year: str(s.academic_year), end_date: str(s.end_date), id: uuidOut(s.id), is_active: bool(s.is_active), marks_deadline: strOrNull(s.marks_deadline), name: str(s.name), school: str(s.school_id),
    start_date: str(s.start_date), term: Number(s.term),
  })));
  router.get('/grades/grades/', (ctx) => {
    const where = ['school_id = ?'];
    const args: unknown[] = [school(ctx)];
    for (const [param, col] of [['student', 'student_id'], ['subject', 'subject_id'], ['sequence', 'sequence_id'], ['school_class', 'school_class_id']] as const) {
      const v = ctx.query.get(param);
      if (v) { where.push(`${col} = ?`); args.push(uuidIn(v)); }
    }
    return paged(ctx, 'grades_grade', where.join(' AND '), args, 'created DESC', serializeGrade);
  });

  // Fees collected so far: nothing is expected until fee structures are assigned to pupils
  router.get('/fees/student-school-fees/', () => ({ status: 200, body: neutral(shapeOf('fees_student_school_fees')) }));
  router.get('/fees/student-school-fees/summary/', () => ({ status: 200, body: neutral(shapeOf('fees_student_school_fees_summary')) }));

  // Referral rewards belong to the cloud platform
  router.get('/orders/orders/my-referral/', () => ({ status: 200, body: neutral(shapeOf('orders_my_referral')) }));
}
