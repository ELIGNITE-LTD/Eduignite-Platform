import type { Db } from '../db/connection';
import { insertRow, nowStamp } from '../db/rows';
import { badRequest, forbidden } from '../http/drf';
import type { Ctx, Router } from '../http/server';
import { str, uuidIn, uuidOut, type Row } from '../serializers/common';
import { serializeSession, serializeRecord } from './people';

const STAFF = ['TEACHER', 'SCHOOL_ADMIN', 'SUB_ADMIN'];
const STATUSES = ['present', 'absent', 'late', 'excused'];
const one = <T>(db: Db, sql: string, ...args: unknown[]) => db.prepare(sql).get(...args) as T | undefined;

/** Port of class_access.can_take_register: principals take any register; a teacher takes the registers of their own classes. */
export function canTakeRegister(db: Db, user: Row, klass: Row): boolean {
  if (klass.school_id !== user.school_id) return false;
  if (user.role === 'SCHOOL_ADMIN' || user.role === 'SUB_ADMIN') return true;
  if (user.role !== 'TEACHER') return false;
  return klass.class_master_id === user.id || Boolean(one(db, 'SELECT 1 FROM grades_classsubject WHERE school_class_id = ? AND teacher_id = ?', klass.id, user.id));
}

function rosterOf(db: Db, klass: Row): Row[] {
  return db.prepare('SELECT * FROM students_student WHERE school_class_id = ? ORDER BY admission_number').all(klass.id) as Row[];
}

function dailySession(db: Db, user: Row, klass: Row, day: string, clientRef: string | null, notes: unknown): { session: Row; created: boolean } {
  let session = one<Row>(db, "SELECT * FROM attendance_attendancesession WHERE school_class_id = ? AND date = ? AND session_type = 'daily'", klass.id, day);
  if (session) {
    if (clientRef && !session.client_ref) db.prepare('UPDATE attendance_attendancesession SET client_ref = ?, modified = ? WHERE id = ?').run(clientRef, nowStamp(), session.id);
    return { session: one<Row>(db, 'SELECT * FROM attendance_attendancesession WHERE id = ?', session.id) as Row, created: false };
  }
  const row = insertRow(db, 'attendance_attendancesession', {
    school_id: user.school_id, school_class_id: klass.id, teacher_id: user.role === 'TEACHER' ? user.id : null, student_class: klass.name, date: day, period: 'daily',
    session_type: 'daily', client_ref: clientRef, notes: notes || null,
  });
  session = one<Row>(db, 'SELECT * FROM attendance_attendancesession WHERE id = ?', row.id) as Row;
  return { session, created: true };
}

function daily(ctx: Ctx) {
  const { db, user, query, body, method } = ctx;
  if (!STAFF.includes(String(user?.role))) return forbidden('Only school staff can take the daily register.');
  const payload = method === 'POST' ? (body ?? {}) : Object.fromEntries(query.entries());
  const klass = one<Row>(db, 'SELECT * FROM school_classes WHERE id = ? AND school_id = ?', uuidIn(payload.school_class), user?.school_id);
  if (!klass) return badRequest({ school_class: 'Choose a class of your school.' });
  if (!canTakeRegister(db, user as Row, klass)) return forbidden('You cannot take the register of this class.');
  const day = String(payload.date ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) return badRequest({ date: 'Use the format YYYY-MM-DD.' });
  const roster = rosterOf(db, klass);

  if (method === 'GET') {
    const session = one<Row>(db, "SELECT * FROM attendance_attendancesession WHERE school_class_id = ? AND date = ? AND session_type = 'daily'", klass.id, day);
    const marks = new Map<string, Row>();
    if (session) for (const r of db.prepare('SELECT * FROM attendance_attendancerecord WHERE session_id = ?').all(session.id) as Row[]) marks.set(String(r.student_id), r);
    return {
      status: 200,
      body: {
        session: uuidOut(session?.id), school_class: uuidOut(klass.id), date: day,
        learners: roster.map((s) => ({ student: uuidOut(s.id), name: str(s.name), admission_number: str(s.admission_number), status: marks.get(String(s.id))?.status ?? null, excuse_note: str(marks.get(String(s.id))?.excuse_note) })),
      },
    };
  }

  let items: any[] = Array.isArray(payload.records) ? payload.records : [];
  if (payload.mark_all_present === true || payload.mark_all_present === 'true' || payload.mark_all_present === 1) {
    // One tap for the class teacher: pupils without a mark yet are present; marks already taken are never overwritten.
    const existing = new Set((db.prepare("SELECT student_id FROM attendance_attendancerecord WHERE session_id IN (SELECT id FROM attendance_attendancesession WHERE school_class_id = ? AND date = ? AND session_type = 'daily')").all(klass.id, day) as Row[]).map((r) => String(r.student_id)));
    const explicit = new Set(items.map((i) => uuidIn(i?.student)));
    items = [...items, ...roster.filter((s) => !existing.has(String(s.id)) && !explicit.has(String(s.id))).map((s) => ({ student: uuidOut(s.id), status: 'present' }))];
  }
  if (!items.length) return badRequest({ records: 'At least one attendance record is required.' });
  const byId = new Map(roster.map((s) => [String(s.id), s]));
  const seen = new Set<string>();
  const cleaned: Array<[string, string, string]> = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') return badRequest({ records: 'Each record must be an object.' });
    const sid = uuidIn(item.student);
    const st = item.status ?? 'present';
    if (!STATUSES.includes(st)) return badRequest({ records: `Invalid status '${st}'.` });
    if (!byId.has(sid)) return badRequest({ records: `Student ${item.student} does not belong to the selected class.` });
    if (seen.has(sid)) return badRequest({ records: `Student ${item.student} appears more than once.` });
    seen.add(sid);
    cleaned.push([sid, st, String(item.excuse_note ?? '')]);
  }
  const clientRef = String(payload.client_ref ?? '').trim().slice(0, 64) || null;
  if (clientRef) {
    const byRef = one<Row>(db, 'SELECT * FROM attendance_attendancesession WHERE school_id = ? AND client_ref = ?', user?.school_id, clientRef);
    if (byRef && (byRef.school_class_id !== klass.id || byRef.date !== day || byRef.session_type !== 'daily')) return badRequest({ client_ref: 'This client reference belongs to a different register.' });
  }
  let result!: { session: Row; created: boolean };
  db.transaction(() => {
    result = dailySession(db, user as Row, klass, day, clientRef, payload.notes);
    for (const [sid, st, note] of cleaned) {
      const rec = one<Row>(db, 'SELECT * FROM attendance_attendancerecord WHERE session_id = ? AND student_id = ?', result.session.id, sid);
      if (!rec) insertRow(db, 'attendance_attendancerecord', { session_id: result.session.id, student_id: sid, status: st, excuse_note: note || null });
      else if (rec.status !== st || str(rec.excuse_note) !== note) {
        db.prepare('UPDATE attendance_attendancerecord SET status = ?, excuse_note = ?, notified_parent = CASE WHEN status != ? THEN 0 ELSE notified_parent END, modified = ? WHERE id = ?').run(st, note || null, st, nowStamp(), rec.id);
      }
    }
  })();
  const records = db.prepare('SELECT * FROM attendance_attendancerecord WHERE session_id = ?').all(result.session.id) as Row[];
  return { status: result.created ? 201 : 200, body: { session: serializeSession(db, result.session), records: records.map((r) => serializeRecord(db, r)) } };
}

/** A teacher records a whole class for a period (secondary). */
function bulkRecord(ctx: Ctx) {
  const { db, user, body } = ctx;
  if (user?.role !== 'TEACHER') return forbidden('Only teachers can record attendance.');
  const klass = (body?.school_class && one<Row>(db, 'SELECT * FROM school_classes WHERE id = ? AND school_id = ?', uuidIn(body.school_class), user.school_id))
    || one<Row>(db, 'SELECT * FROM school_classes WHERE school_id = ? AND lower(name) = lower(?)', user.school_id, String(body?.student_class ?? body?.class_name ?? ''));
  const studentClass = klass ? str(klass.name) : String(body?.student_class ?? body?.class_name ?? '');
  const day = body?.date;
  const period = body?.period ?? 'full_day';
  const items: any[] = Array.isArray(body?.records) ? body.records : [];
  if (!studentClass || !day || !items.length) return badRequest('student_class, date, and records are required.');
  let session: Row | undefined;
  const written: Row[] = [];
  const err = db.transaction(() => {
    session = one<Row>(db, 'SELECT * FROM attendance_attendancesession WHERE teacher_id = ? AND school_id = ? AND student_class = ? AND date = ? AND period = ?', user.id, user.school_id, studentClass, day, period);
    if (!session) {
      const created = insertRow(db, 'attendance_attendancesession', { school_id: user.school_id, school_class_id: klass?.id ?? null, teacher_id: user.id, student_class: studentClass, date: day, period, session_type: 'period', subject_id: body?.subject ? uuidIn(body.subject) : null });
      session = one<Row>(db, 'SELECT * FROM attendance_attendancesession WHERE id = ?', created.id) as Row;
    }
    const roster = klass ? rosterOf(db, klass) : (db.prepare('SELECT * FROM students_student WHERE school_id = ? AND student_class = ?').all(user.school_id, studentClass) as Row[]);
    const valid = new Set(roster.map((s) => String(s.id)));
    for (const item of items) {
      const sid = uuidIn(item.student);
      if (!valid.has(sid)) return `Student ${item.student} does not belong to the selected class.`;
      const st = item.status ?? 'present';
      if (!STATUSES.includes(st)) return `Invalid status '${st}'.`;
      const rec = one<Row>(db, 'SELECT * FROM attendance_attendancerecord WHERE session_id = ? AND student_id = ?', (session as Row).id, sid);
      if (rec) db.prepare('UPDATE attendance_attendancerecord SET status = ?, excuse_note = ?, modified = ? WHERE id = ?').run(st, item.excuse_note || null, nowStamp(), rec.id);
      else insertRow(db, 'attendance_attendancerecord', { session_id: (session as Row).id, student_id: sid, status: st, excuse_note: item.excuse_note || null });
      written.push(one<Row>(db, 'SELECT * FROM attendance_attendancerecord WHERE session_id = ? AND student_id = ?', (session as Row).id, sid) as Row);
    }
    return null;
  })();
  if (err) return badRequest(err);
  return { status: 201, body: { session: serializeSession(db, session as Row), records: written.map((r) => serializeRecord(db, r)) } };
}

export function registerAttendance(router: Router): void {
  router.get('/attendance/sessions/daily/', daily);
  router.post('/attendance/sessions/daily/', daily);
  router.post('/attendance/records/bulk_record/', bulkRecord);
}
