import type { Db } from '../db/connection';
import { bool, dec, str, strOrNull, uuidOut, type Row } from './common';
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
