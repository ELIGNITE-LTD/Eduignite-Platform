import type { Db } from '../db/connection';
import { bool, dec, iso, str, strOrNull, uuidOut, type Row } from './common';
import { serializeStudentUser } from './user';

export function serializeStudent(db: Db, s: Row): Row {
  const klass = s.school_class_id ? (db.prepare('SELECT * FROM school_classes WHERE id = ?').get(s.school_class_id) as Row | undefined) : undefined;
  const sub = klass?.sub_school_id ? (db.prepare('SELECT name FROM sub_schools WHERE id = ?').get(klass.sub_school_id) as Row | undefined) : undefined;
  const user = s.user_id ? (db.prepare('SELECT * FROM users WHERE id = ?').get(s.user_id) as Row | undefined) : undefined;
  const parents = db.prepare('SELECT COUNT(*) AS n FROM students_parentstudentlink WHERE student_id = ?').get(s.id) as { n: number };
  const studentClass = str(klass?.name ?? s.student_class);
  return {
    admission_date: strOrNull(s.admission_date), admission_number: str(s.admission_number), annual_average: dec(s.annual_average),
    class_level: str(s.class_level), date_of_birth: strOrNull(s.date_of_birth), display_avatar: strOrNull(user?.avatar),
    display_matricule: str(s.matricule ?? user?.matricule), full_name: str(s.name), gender: str(s.gender), guardian_links: [],
    guardian_name: str(s.guardian_name), guardian_phone: str(s.guardian_phone), guardian_whatsapp: strOrNull(s.guardian_whatsapp),
    guardians_count: 0, id: uuidOut(s.id), is_graduated: false, is_on_honour_roll: bool(s.is_on_honour_roll), parent_count: parents.n,
    parent_links: [], place_of_birth: str(s.place_of_birth), qr_code: strOrNull(s.qr_code), school: str(s.school_id),
    school_class_id: uuidOut(s.school_class_id) ?? '', school_class_name: studentClass, section: str(s.section), student_class: studentClass,
    sub_school_name: str(sub?.name), user: user ? serializeStudentUser(db, user, studentClass) : null,
  };
}

function ageOf(dob: unknown): number | null {
  if (!dob) return null;
  const d = new Date(String(dob));
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) age -= 1;
  return age;
}

/** The single-student answer (detail, create): the list item plus age, timestamps and the guardian and parent links. */
export function serializeStudentDetail(db: Db, s: Row, extra: Row = {}): Row {
  const base = serializeStudent(db, s);
  delete base.guardians_count;
  delete base.parent_count;
  const guardianLinks = (db.prepare('SELECT * FROM student_guardians WHERE student_id = ?').all(s.id) as Row[]).map((l) => {
    const g = (db.prepare('SELECT * FROM guardians WHERE id = ?').get(l.guardian_id) as Row | undefined) ?? {};
    const students = (db.prepare('SELECT COUNT(*) AS n FROM student_guardians WHERE guardian_id = ?').get(l.guardian_id) as { n: number }).n;
    return {
      can_pickup: bool(l.can_pickup), created: iso(l.created), emergency_contact: bool(l.emergency_contact),
      guardian: { created: iso(g.created), email: str(g.email), id: uuidOut(g.id), modified: iso(g.modified), name: str(g.name), national_id: str(g.national_id), occupation: str(g.occupation), phone: str(g.phone), students_count: students, user: uuidOut(g.user_id), whatsapp: str(g.whatsapp) },
      guardian_id: uuidOut(l.guardian_id), id: uuidOut(l.id), is_primary: bool(l.is_primary), modified: iso(l.modified), relationship: str(l.relationship), student: uuidOut(l.student_id), student_name: str(s.name),
    };
  });
  const parentLinks = (db.prepare('SELECT * FROM students_parentstudentlink WHERE student_id = ?').all(s.id) as Row[]).map((l) => {
    const p = (db.prepare('SELECT name FROM users WHERE id = ?').get(l.parent_id) as Row | undefined) ?? {};
    return { created_at: iso(l.created), id: uuidOut(l.id), is_primary: bool(l.is_primary), parent: uuidOut(l.parent_id), parent_name: str(p.name), relationship: str(l.relationship), student: uuidOut(l.student_id), student_name: str(s.name) };
  });
  return { ...base, age: ageOf(s.date_of_birth), created: iso(s.created), display_name: str(s.name), modified: iso(s.modified), guardian_links: guardianLinks, parent_links: parentLinks, ...extra };
}
