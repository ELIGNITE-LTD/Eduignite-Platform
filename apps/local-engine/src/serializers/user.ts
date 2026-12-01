import type { Db } from '../db/connection';
import { bool, iso, json, str, strOrNull, uuidOut, type Row } from './common';
import { schoolBrief } from './school';

/** The signed-in person: /auth/me/ and inside the login answer. Offline schools have no founders or platform executives. */
export function serializeMe(db: Db, u: Row): Row {
  const school = u.school_id ? (db.prepare('SELECT * FROM schools WHERE id = ?').get(u.school_id) as Row | undefined) : undefined;
  return {
    ai_request_count: Number(u.ai_request_count ?? 0), allowed_modules: json(u.allowed_modules, []), avatar: strOrNull(u.avatar),
    date_joined: iso(u.date_joined), email: str(u.email), id: uuidOut(u.id), is_active: bool(u.is_active), is_founder: false,
    is_license_paid: bool(u.is_license_paid), is_platform_executive: false, is_school_admin: u.role === 'SCHOOL_ADMIN',
    matricule: str(u.matricule), must_change_password: bool(u.must_change_password), name: str(u.name), phone: str(u.phone),
    role: str(u.role), school: school ? schoolBrief(school) : null, uid: strOrNull(u.uid), whatsapp: strOrNull(u.whatsapp),
  };
}

/** A user as nested inside a student record. */
export function serializeStudentUser(db: Db, u: Row, studentClass: string): Row {
  const school = u.school_id ? (db.prepare('SELECT name FROM schools WHERE id = ?').get(u.school_id) as Row | undefined) : undefined;
  return {
    avatar: strOrNull(u.avatar), date_joined: iso(u.date_joined), draft_delete_after: iso(u.draft_delete_after), draft_reason: str(u.draft_reason),
    draft_reminder_count: Number(u.draft_reminder_count ?? 0), drafted_at: iso(u.drafted_at), email: str(u.email),
    employment_type: str(u.employment_type), id: uuidOut(u.id), is_active: bool(u.is_active), is_drafted: bool(u.is_drafted),
    is_license_paid: bool(u.is_license_paid), is_platform_executive: false, is_school_admin: u.role === 'SCHOOL_ADMIN',
    is_suspended: false, matricule: str(u.matricule), name: str(u.name), phone: strOrNull(u.phone), role: str(u.role),
    school_id: str(u.school_id), school_name: str(school?.name), student_class: studentClass, subjects_taught: [],
    suspended_until: null, suspension_reason: '', whatsapp: strOrNull(u.whatsapp),
  };
}
